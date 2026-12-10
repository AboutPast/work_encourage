#!/usr/bin/env bash
set -euo pipefail
umask 077

backup_dir=${1:-/var/backups/workencourager-auto}
retention_days=${2:-14}
if [[ $# -gt 2 || "$backup_dir" != /* || ! "$retention_days" =~ ^[1-9][0-9]{0,3}$ ]]; then
    printf 'Usage: %s [absolute-backup-directory] [retention-days]\n' "$0" >&2
    exit 2
fi

install -d -m 0700 -- "$backup_dir"
exec 9>"$backup_dir/.backup.lock"
flock -n 9

site_root=opt/1panel/apps/openresty/openresty
timestamp=$(date -u +%Y%m%dT%H%M%SZ)
archive="$backup_dir/workencourager-$timestamp.tar.gz"
stage=$(mktemp -d -- "$backup_dir/.workencourager.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT

# Use the existing container credentials without placing the password in command arguments.
docker exec romate-mysql sh -eu -c '
    export MYSQL_PWD="${MYSQL_ROOT_PASSWORD:?Missing MySQL root password}"
    exec mysqldump --user=root --single-transaction --quick --no-tablespaces \
        --set-gtid-purged=OFF --routines --events --triggers --databases work_encourage
' > "$stage/work_encourage.sql"
test -s "$stage/work_encourage.sql"

tar -czf "$stage/backup.tar.gz" \
    --exclude="$site_root/www/sites/workencourager_api/app/node_modules" \
    --exclude="$site_root/www/sites/workencourager_api/app/work-encourager-backend.tar.gz" \
    -C "$stage" work_encourage.sql \
    -C / \
    "$site_root/www/sites/workencourager_api" \
    "$site_root/www/sites/salary.aboutpast.cloud" \
    "$site_root/conf/conf.d/workencourager_api.conf" \
    "$site_root/conf/conf.d/salary.aboutpast.cloud.conf" \
    etc/systemd/system/workencourager-api.service
gzip -t "$stage/backup.tar.gz"
tar -tzf "$stage/backup.tar.gz" > /dev/null

# Publish only complete archives and rotate only archives produced by this script.
ln -- "$stage/backup.tar.gz" "$archive"
find "$backup_dir" -maxdepth 1 -type f -regextype posix-extended \
    -regex '.*/workencourager-[0-9]{8}T[0-9]{6}Z\.tar\.gz' \
    -mmin "+$((retention_days * 1440))" -delete
printf 'Backup saved to %s\n' "$archive"
