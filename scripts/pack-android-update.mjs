import { constants, createHash, createPublicKey, generateKeyPairSync, sign } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { zipSync } from 'fflate';

const keyPath = join(homedir(), '.workencourager', 'android-update-signing.pem');
const publicKeyPath = 'src/android-update-public-key.json';
const maxPayloadLength = 512;
const [revisionArgument] = process.argv.slice(2);

if (revisionArgument === '--init-key') {
  if (!existsSync(keyPath)) {
    if (existsSync(publicKeyPath)) throw new Error('Restore the private key matching the public key in the project.');
    mkdirSync(join(homedir(), '.workencourager'), { recursive: true, mode: 0o700 });
    const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    writeFileSync(keyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { flag: 'wx', mode: 0o600 });
  }
  const publicKey = createPublicKey(readFileSync(keyPath)).export({ type: 'spki', format: 'der' }).toString('base64');
  if (!existsSync(publicKeyPath)) writeFileSync(publicKeyPath, JSON.stringify(publicKey) + '\n', { flag: 'wx' });
  if (JSON.parse(readFileSync(publicKeyPath, 'utf8')) !== publicKey) throw new Error('Android update signing key mismatch.');
  process.exit(0);
}

const isApk = revisionArgument === '--apk';
const revision = Number(revisionArgument);
if (!isApk && (!/^[1-9]\d*$/.test(revisionArgument ?? '') || !Number.isSafeInteger(revision))) {
  throw new Error('Usage: npm run android:pack-update -- <positive revision | --apk>');
}

const gradle = readFileSync('android/app/build.gradle', 'utf8');
const nativeVersion = gradle.match(/^\s*versionName "(\d+\.\d+\.\d+)"\s*$/m)?.[1];
if (!nativeVersion) throw new Error('Set a three-part Android versionName in android/app/build.gradle.');

const releaseHeading = isApk ? `Android ${nativeVersion}` : `Android ${nativeVersion} · 热更新 ${revision}`;
const releaseSection = readFileSync('CHANGELOG.md', 'utf8')
  .split(/^## /m)
  .find(section => section.split(/\r?\n/, 1)[0].trim() === releaseHeading);
const releaseNotes = Array.from((releaseSection ?? '').matchAll(/^- +([^\r\n]+)/gm), match => match[1].trim())
  .filter(Boolean);
if (!releaseNotes.length) {
  throw new Error(`Add update notes under "## ${releaseHeading}" in CHANGELOG.md.`);
}

const formatPayload = sha256 => JSON.stringify(isApk
  ? { nativeVersion, releaseNotes }
  : { nativeVersion, revision, sha256, releaseNotes });
// Existing Android versions accept at most 512 UTF-16 code units in the signed payload.
if (formatPayload('0'.repeat(64)).length > maxPayloadLength) {
  throw new Error(`Shorten the notes under "## ${releaseHeading}" in CHANGELOG.md. The signed payload exceeds ${maxPayloadLength} characters.`);
}

const privateKey = readFileSync(keyPath);
const publicKey = createPublicKey(privateKey).export({ type: 'spki', format: 'der' }).toString('base64');
if (publicKey !== JSON.parse(readFileSync(publicKeyPath, 'utf8'))) throw new Error('Android update signing key mismatch.');

function writeManifest(path, payload) {
  const signature = sign('sha256', Buffer.from(payload), {
    key: privateKey, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: 32,
  }).toString('base64');
  writeFileSync(path, JSON.stringify({ payload, signature }, null, 2) + '\n');
}

if (isApk) {
  const output = join('work', 'android-updates', 'latest-apk.json');
  mkdirSync(join('work', 'android-updates'), { recursive: true });
  writeManifest(output, formatPayload());
  console.log(output);
  process.exit(0);
}

const buildDir = 'work/android-dist';
const files = {};
for (const file of readdirSync(buildDir, { recursive: true, withFileTypes: true })) {
  if (!file.isFile()) continue;
  const path = join(file.parentPath, file.name);
  const zipPath = relative(buildDir, path).split(sep).join('/');
  files[zipPath] = readFileSync(path);
}
if (!files['index.html'] || !Object.keys(files).some(name => name.startsWith('assets/') && name.endsWith('.js'))) {
  throw new Error('Android build is incomplete. Run npm run android:build-web.');
}

const zip = zipSync(files, { level: 6 });
const sha256 = createHash('sha256').update(zip).digest('hex');
const output = join('work', 'android-updates', nativeVersion, String(revision));
mkdirSync(output, { recursive: true });
const bundle = join(output, `bundle-${revision}-${sha256}.zip`);
writeFileSync(bundle, zip);
writeManifest(join(output, 'latest.json'), formatPayload(sha256));
console.log(output);
