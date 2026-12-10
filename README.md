# 上班鼓励器（多端协同版）

基于 React + Vite + Capacitor 的「上班鼓励器」，新增数据库驱动的多端协同能力。

## 目录说明

```
.
├── src/                  # 前端源码
├── server/               # Node.js 后端
├── database/init.sql     # 数据库建表脚本
├── android/              # Capacitor Android 工程
└── e2e/                  # Playwright 端到端测试
```

## 本地开发

### 1. 启动后端

```bash
cd server
npm install
cp .env.example .env      # 按需修改配置
npm run dev
```

后端默认运行在 http://localhost:3000。

### 2. 启动前端

```bash
npm install
npm run dev
```

前端默认运行在 http://localhost:5173。要连接本机后端，启动前设置 `VITE_API_BASE_URL=http://localhost:3000`。端口以 `server/.env` 为准。

## 公网部署

### 后端

1. 将 `server/` 上传到你的云服务器；
2. 安装 Node.js 20+，执行 `npm install` 和 `npm run build`；
3. 复制 `.env.example` 为 `.env` 并填写真实的数据库密码和 `JWT_SECRET`；
4. 使用 `pm2` 或 `systemd` 持久运行 `npm start`；
5. 为 HTTPS 站点的 `/api/` 配置反向代理，见 [后端部署说明](server/README.md#在现有-https-站点添加反向代理)；
6. 在 `.env` 的 `ALLOWED_ORIGINS` 中加入你的前端域名。

### 前端

HTTPS 网页默认请求当前站点的 `/api/`，执行 `npm run build` 即可。如果 API 使用单独的 HTTPS 域名，可以在构建时指定 API 地址。

```bash
# PowerShell
$env:VITE_API_BASE_URL="https://your-server.com"
npm run build

# Linux / macOS
VITE_API_BASE_URL=https://your-server.com npm run build
```

构建产物在 `dist/` 目录，可部署到任意静态服务器，或同步到 Capacitor Android：

```bash
npm run android:sync
```

### Android APK 热更新

首次通过 `npm run android:assemble` 生成带更新检查的 APK。旧用户使用与原 APK 相同的签名覆盖安装一次。App 启动或回到前台时检查 `salary.aboutpast.cloud` 上的版本清单并校验签名，点击设置中的版本号也可以手动检查。发现新版时，弹窗显示版本号和更新内容。用户点「立即更新」后才下载并应用 ZIP，热更新启动失败时会回退。若同时有新版 APK，优先提示下载 APK 并由 Android 系统覆盖安装。

每次发布都在 [版本记录](CHANGELOG.md) 中补充用户可见的变化。发布热更新时，以 `## Android 1.2.2 · 热更新 1` 为例，标题使用目标 APK 的 `versionName` 和本次更新序号，正文用 `- ` 逐条列出简短说明。打包脚本读取对应条目并将说明写入签名清单。

只修改 App 的 Web 界面和逻辑时，在项目根目录运行以下命令。更新序号从 1 开始，在同一个 APK 版本内递增。

```bash
npm run android:build-web
npm run android:pack-update -- 1
```

生成的 ZIP 和 `latest.json` 在 `work/android-updates/<versionName>/<更新序号>/`。服务器发布目录为 `/opt/1panel/apps/openresty/openresty/www/sites/salary.aboutpast.cloud/app-updates/android/<versionName>/`。先上传 ZIP，再把清单上传为 `.latest.json.pending`，最后在服务器的同一目录执行 `mv -f .latest.json.pending latest.json`。

热更新私钥保存在打包电脑用户目录下的 `.workencourager/android-update-signing.pem`。换电脑打包时需转移这把私钥，App 内置的公钥才能验证新版。修改原生代码、原生插件或权限时，递增 Android 的 `versionCode` 和 `versionName`，重新打包 APK，并按新的 `versionName` 在服务器上创建更新目录。

发布 APK 时，在版本记录的 `## Android <versionName>` 标题下写入更新说明。在 Android 更新目录上传 `<versionName>/work-encourager-<versionName>.apk`，再用 `npm run android:pack-update -- --apk` 生成 `work/android-updates/latest-apk.json`。确认 APK 下载可用后，把签名清单发布到服务器的 `app-updates/android/latest-apk.json`。已支持 APK 检查的客户端会在下次检查时提示用户。

#### 排查「检查更新失败」

某个 APK 版本还没有热更新包时，`<versionName>/latest.json` 返回 HTTP `404`。Android WebView 从 `https://localhost` 请求清单，`404` 响应也必须带上 `Access-Control-Allow-Origin: https://localhost`。如果站点把 `404` 转到通用错误页，更新目录配置里的跨域响应头可能丢失，App 就会提示「检查更新失败」。

在站点的 `proxy/android-app-updates.conf` 中，为 `/app-updates/android/` 的 `location` 添加 `error_page 404 = @android_updates_not_found;`。在同一个 `server` 块中添加专用的错误响应，并保留更新目录原有的跨域响应头。

```nginx
location @android_updates_not_found {
    default_type application/json;
    add_header Access-Control-Allow-Origin "https://localhost" always;
    add_header Cache-Control "no-store" always;
    add_header Strict-Transport-Security "max-age=31536000" always;
    return 404 '{"message":"Not found"}';
}
```

用 `openresty -t` 验证配置并重载，再带 Android 的 `Origin` 请求两种清单。下面用已有热更新的 `1.2.3` 和一个未发布的版本 `0.0.0` 验证 `200` 和 `404`，两种响应都应带上跨域响应头。

```bash
curl -sS -D - -o /dev/null -H 'Origin: https://localhost' https://salary.aboutpast.cloud/app-updates/android/1.2.3/latest.json
curl -sS -D - -o /dev/null -H 'Origin: https://localhost' https://salary.aboutpast.cloud/app-updates/android/0.0.0/latest.json
```

服务器修复后，用户可直接在 App 设置中再点一次「检查更新」，无需重装。已安装最新 APK 且该版本没有热更新包时，应显示「当前已是最新版本」。

## 数据库

已提供 `database/init.sql`，可直接在 MySQL 中执行：

```bash
mysql -h 43.136.18.145 -P 3306 -u root -p work_encourage < database/init.sql
```

`users` 表结构：

| 字段 | 说明 |
|------|------|
| username | 用户名称 |
| account | 登录账号（唯一） |
| password_hash | bcrypt 加密后的密码 |
| data_json | 用户全部应用数据的 JSON 字符串 |
| created_at / updated_at | 创建/更新时间 |

## 安全提示

- 生产环境必须启用 HTTPS；
- `server/.env` 中的 `JWT_SECRET` 应使用随机长字符串；
- 数据库 root 密码应限制访问 IP，建议为应用单独创建 MySQL 用户；
- 不要把 `server/.env` 提交到代码仓库。

## 测试

```bash
npm test          # 单元测试
npm run test:e2e  # Playwright 端到端测试
```
