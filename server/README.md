# 上班鼓励器后端

为「上班鼓励器」提供多端协同服务：用户注册/登录、云端数据上传/恢复。

## 目录结构

```
server/
  src/index.ts   # 主入口
  package.json
  tsconfig.json
  .env.example   # 环境变量模板
```

## 快速开始

### 1. 安装依赖

```bash
cd server
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env`，并修改：`JWT_SECRET` 必须是一段随机长字符串，不要泄露。

### 3. 确认数据库

确保 MySQL 中已创建 `work_encourage` 数据库。启动服务时会自动建 `users` 表，也可以提前执行根目录的 `database/init.sql`。

### 4. 启动

开发（带热重载）：

```bash
npm run dev
```

生产：

```bash
npm run build
npm start
```

默认监听 `0.0.0.0:3000`。

## API 说明

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/auth/register` | 注册 { username, account, password } |
| POST | `/api/auth/login` | 登录 { account, password } |
| GET | `/api/data` | 获取当前账号的云端数据和版本。同一版本请求可返回 `unchanged: true` |
| POST | `/api/data` | 合并并保存当前账号的数据，返回 `{ ok: true, data, version }` |
| GET | `/api/data/events` | 建立当前账号的 SSE 连接，接收就绪和数据变更通知 |
| GET | `/api/health` | 健康检查 |

登录和同步需要在请求头中携带 `Authorization: Bearer <token>`。

收支和排班调整分别按记录 ID 合并。同一条记录以客户端提供的修改时间为准，删除与编辑时间相同时优先删除。缺少修改时间的旧客户端仍可上传独立新增记录，同 ID 时沿用已有云端值。薪资设置以最近一次保存为准。

## 部署到公网

### 当前服务器目录

| 用途 | 服务器路径 |
|------|-----------|
| 后端应用、`.env` 和 `node_modules/` | `/opt/1panel/apps/openresty/openresty/www/sites/workencourager_api/app/` |
| API 站点的 OpenResty 网站根目录 | `/opt/1panel/apps/openresty/openresty/www/sites/workencourager_api/index/` |
| HTTPS 前端网页 | `/opt/1panel/apps/openresty/openresty/www/sites/salary.aboutpast.cloud/index/` |
| 后端 systemd 服务配置 | `/etc/systemd/system/workencourager-api.service` |

更新后端时，把部署包上传到 `workencourager_api/app/`，并保留该目录里的 `.env`。更新完成后执行 `sudo systemctl restart workencourager-api.service`，再访问 `https://salary.aboutpast.cloud/api/health` 检查服务。

### 部署已打包的后端

解压 `work-encourager-backend.tar.gz`，进入包含 `package.json`、`package-lock.json` 和 `dist/` 的目录。将服务器现有的 `.env` 放在这个目录下。

在运行后端的 Node.js 环境中执行以下命令。使用 1Panel 的 Node.js 容器时，在该容器内的应用目录执行。

```bash
npm ci --omit=dev
```

安装成功后，在 1Panel 中启动或重启应用，启动命令填 `npm start`。压缩包已包含编译后的 `dist/index.js`。

### 从源码部署后端

将 `server` 目录上传到服务器，在 Node.js 20+ 环境下进入该目录，执行 `npm ci` 和 `npm run build`，再用 `pm2` 或 `systemd` 持久运行 `npm start`。

### 发布前端

在本地项目根目录执行 `npm run build`，将生成的 `dist/` 发布到 HTTPS 站点。网页默认从当前站点请求 `/api/`。按下文将站点的 `/api/` 代理到 Node 服务。

### 在现有 HTTPS 站点添加反向代理

将下面的 `location` 加到已有站点的 `server` 块内。这里按当前项目配置使用端口 `3001`。如果 1Panel 的代理和 Node 服务运行在不同容器内，请把 `127.0.0.1:3001` 换成代理可访问的后端地址。保留 `proxy_pass` 目标的写法，以便把完整的 `/api/...` 路径交给 Node。

```nginx
location /api/ {
    proxy_pass http://127.0.0.1:3001;
    client_max_body_size 5m;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
}

location = /api/data/events {
    proxy_pass http://127.0.0.1:3001;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_read_timeout 60s;
}
```

SSE 只发送通知，客户端据此读取新版本。当前后端使用单个 Node 进程分发通知。重新连接后客户端会检查数据库中的最新版本。

将 `https://salary.aboutpast.cloud` 加入服务器 `.env` 的 `ALLOWED_ORIGINS`。如需支持 Android APK，同时允许 `https://localhost`。修改后重启 Node 服务。发布前验证以下命令返回 `{"ok":true}`。

```bash
curl -fsS https://salary.aboutpast.cloud/api/health
```

## 安全提示

- `.env` 文件不要提交到代码仓库；
- 生产环境必须启用 HTTPS；
- 数据库 root 密码应改为强密码，并限制访问 IP；
- 建议为应用单独创建一个 MySQL 用户，而非使用 root。

## 连接
公网ip:43.136.18.145
端口：22
私钥地址：D:\gpt.pem
用户名：ubuntu  
