# Nimora - 安装与部署指南

## 前置条件

- **Node.js 24.x 或更高版本**（图像处理使用 `sharp`）
- **Git**
- **GitHub OAuth App**（用于 `/admin` 单管理员登录授权；仅本地预览公开页面可先留空）

---

## 本地开发配置

1. **克隆仓库并安装依赖**

   ```bash
   git clone https://github.com/IsQuyet/nimora.git
   cd nimora
   npm ci
   ```

2. **配置最小启动环境变量**

   复制示例配置到 `.env.local`（不入库）：

   ```bash
   cp .env.example .env.local
   ```

   启动仅依赖数据库与登录/加密锚点（R2/S3 存储与 AI 供应商全部在登录后到 `/admin/settings` 图形界面配置，不再使用 `S3_*` 或 `AI_*` 环境变量），各变量定义见 [.env.example](./.env.example)：

   | 分组 | 变量名 | 必填范围 | 说明 |
   | --- | --- | --- | --- |
   | `[1/4]` 站点与部署 | `SITE_URL` | **自建生产构建必填**；本地开发与 Vercel 等平台可留空 | 完整的 HTTP 或 HTTPS 站点根地址（例如 `https://example.com`），不含末尾斜杠或子路径；本地开发默认 `http://localhost:3000`。 |
   | `[1/4]` 站点与部署 | `NIMORA_DEPLOY_MODE` | 可选 | 部署形态：`self-hosted`（有持久本地盘，默认）或 `serverless`（无持久本地盘，Vercel 等环境自动识别）。 |
   | `[2/4]` 数据库与目录 | `DATABASE_URL` | **`serverless` 必填**；`self-hosted` 可选 | PostgreSQL 连接字符串（`postgres://...` 或 `postgresql://...`）。`self-hosted` 留空时使用嵌入式 PGlite；`serverless` 未配置时首页会提示待配置数据库。 |
   | `[2/4]` 数据库与目录 | `DATABASE_PATH` | 可选，默认 `.data/pgdata` | 仅在 `self-hosted` 且留空 `DATABASE_URL` 时生效，指定本地 PGlite 数据目录路径。 |
   | `[2/4]` 数据库与目录 | `DATA_DIR` | 可选，默认取 `dirname(DATABASE_PATH)` | 仅在 `self-hosted` 生效，用于保存本地媒体文件 `media/` 与自动生成的 `auth-secret`。 |
   | `[3/4]` 管理员认证与加密 | `AUTH_SECRET` | `serverless` 开启后台登录及加密存库必填；`self-hosted` 留空自动生成 | Better Auth 会话签名密钥，同时作为后台 S3/R2 凭据与 AI API Key 入库加密（AES-256-GCM）的根密钥。 |
   | `[3/4]` 管理员认证与加密 | `GITHUB_CLIENT_ID` | 登录后台必填 | GitHub OAuth App 的 Client ID。 |
   | `[3/4]` 管理员认证与加密 | `GITHUB_CLIENT_SECRET` | 登录后台必填 | GitHub OAuth App 的 Client Secret。 |
   | `[3/4]` 管理员认证与加密 | `ADMIN_GITHUB_ID` | 登录后台必填 | 唯一管理员的 **GitHub 数字账号 ID**（不是用户名，也不是 Client ID）。 |
   | `[3/4]` 管理员认证与加密 | `TOOL_APPROVAL_SECRET` | 可选 | Agent 保存草稿人工审批令牌的 HMAC 签名密钥；留空时自动由 `AUTH_SECRET` 派生。 |
   | `[4/4]` 开发与容器 | `ALLOWED_DEV_ORIGINS` | 可选 | Next.js 开发服务器额外允许的来源（逗号分隔，适合局域网或反向代理本地联调）。 |

3. **配置 GitHub OAuth 回调地址**

   在 GitHub Settings → Developer settings → OAuth Apps 中创建应用：
   - **Homepage URL**：填写你的站点根地址（本地开发为 `http://localhost:3000`，生产环境为 `SITE_URL` 或 Vercel 域名）。
   - **Authorization callback URL**：必须填写为：
     ```text
     <SITE_URL>/api/auth/callback/github
     ```
     例如本地开发填写 `http://localhost:3000/api/auth/callback/github`，正式站填写 `https://example.com/api/auth/callback/github`。
   - **获取数字账号 ID**：可打开 GitHub 主页右键头像看 `/u/<数字>`、访问 `https://api.github.com/users/<你的用户名>`，或启动后直接在 `/admin/login` / `/admin/guide` 使用站内查询工具获取，填入 `ADMIN_GITHUB_ID`。

4. **启动开发服务器**

   ```bash
   npm run dev
   ```

   `predev` 钩子会自动执行 `npm run setup`，完成建库、执行 `./drizzle` 下所有 PostgreSQL 迁移并准备会话密钥。访问 `http://localhost:3000` 即可浏览站点。

5. **后台设置与扩展配置**

   默认站点信息与示例个人资料位于 [content/site.json](./content/site.json)，会在全新空库首次初始化时一次性写入数据库。登录 `/admin` 后可在统一设置中心完成全部配置（支持即时生效）：
   - `/admin/settings/site`：站点标题、简介、作者信息、社交链接、Projects 与 Work Experience（支持随时导出或导入 `site.json`）。
   - `/admin/settings/homepage`：首页各区块顺序、显隐与精选条目。
   - `/admin/settings/storage`：切换本地磁盘或配置 Cloudflare R2 / AWS S3 / MinIO 对象存储（密钥加密存入数据库）并测试连接。
   - `/admin/settings/agent`：配置 OpenAI / Anthropic / Google 官方 API Key 或任意第三方兼容供应商，测试连接拉取模型并设置侧边抽屉可用模型。

---

## 数据持久化、迁移与导入

### 1. 数据库与目录结构

- **远程 / 容器化 PostgreSQL 模式**（设置 `DATABASE_URL`）：业务数据、会话与加密后的存储/AI 凭据全部保存在目标 PostgreSQL 实例；媒体文件存放在后台配置的 S3/R2 私有桶，应用容器自身完全无状态。
- **零依赖单机模式**（留空 `DATABASE_URL`）：数据统一落地在 `DATA_DIR`（默认为 `.data/`）：

```text
<持久化目录>/
├── pgdata/           # 嵌入式 PostgreSQL（PGlite）数据目录
├── auth-secret       # 首次初始化自动生成的会话与加密根密钥
└── media/            # 本地存储模式下转码后的 WebP 媒体文件
```

- **Drizzle 迁移**：数据库表结构定义于 `modules/*/server/schema.ts`。更新代码后运行 `npm run setup`（生产使用 `npm run setup -- --production`）会按 `./drizzle` 顺序应用增量 PostgreSQL 迁移。`npm run dev` 与 `npm start` 都会通过 `predev` / `prestart` 自动触发该脚本。

### 2. 一次性示例初始化（Bootstrap Seed）与显式导入导出

仓库内的 `content/` 目录同时作为人类可读的数据格式文档与首次空库初始化数据源：
- `content/site.json`：默认站点信息、个人资料、Projects 与 Work Experience（`nimora-site/v1`）。
- `content/blog/*.md`：带 YAML front matter（`id`、`title`、`description`、`format: nimora-post/v1`）的示例文章。
- `content/gallery/`：示例图片与 `gallery.json` 元数据清单（仅在具备持久化本地盘或已配置 S3/R2 存储时自动初始化）。

仅当全新空库首次执行 `npm run setup` 时会一次性写入上述默认数据并记录标记；之后你在后台修改或删除示例文章、画廊与配置，不会因为重启或重新部署而复活。后续如需增量导入新文章或单篇导入导出：

- **批量导入 `content/blog/*.md` 中尚未入库的文章并发布**（已存在 ID 自动跳过）：
  ```bash
  npm run db:import
  ```
- **命令行导入/导出单个 Markdown 文件**（以 front matter 中的 `id` 为文章 UUID，不以文件名定位；导入只更新草稿，不直接发布）：
  ```bash
  npm run db:post-file -- import ./path/to/article.md
  npm run db:post-file -- export <postId> ./out/article.md --published
  ```
  针对生产数据库执行时，在末尾追加 `--production` 或提前设置 `NODE_ENV=production` 与 `DATABASE_URL` / `DATABASE_PATH`。
- **后台界面导入**：登录管理员后访问 `/admin/import` 上传 `.md` / `.markdown` 文件。

---

## 方案 A：单机 VPS 部署（Docker Compose 或裸机）

### Docker Compose（推荐 VPS 方案）

仓库自带 [Dockerfile](./Dockerfile) 与 [compose.yaml](./compose.yaml)（PostgreSQL 17 + Nimora）：

```bash
cp .env.example .env
# 编辑 .env，填写 SITE_URL、GITHUB_CLIENT_ID、GITHUB_CLIENT_SECRET、ADMIN_GITHUB_ID、AUTH_SECRET 等
docker compose up -d --build
```

### 裸机 Node.js + 反向代理

1. 在 `.env.production.local` 或系统环境中配置 `SITE_URL`（以及可选 `DATABASE_URL` / `DATABASE_PATH`、`GITHUB_*`、`ADMIN_GITHUB_ID`）。
2. 校验与构建：
   ```bash
   npm ci
   npm test
   npm run lint
   npm run check-types
   npm run build
   ```
3. 启动服务：
   ```bash
   npm start -- --hostname 127.0.0.1 --port 3000
   ```
   建议使用 `systemd` 或 `pm2` 守护进程，由 Nginx / Caddy 在前端终止 HTTPS 后反代至 `127.0.0.1:3000`（需透传 `Host`、`X-Forwarded-Proto` 与 `X-Forwarded-Host` 请求头）。

---

## 方案 B：无状态托管部署（Serverless，如 Vercel）

平台兼容层会在 `serverless` 形态下统一执行无持久盘约束，并自动对接受支持平台的默认域名。下面以自带 [vercel.json](./vercel.json) 的 Vercel 为例（构建时自动执行 `npx tsx scripts/setup.ts --production && npm run build`）：

### 第一步：部署与挂载 PostgreSQL

1. 点击 [README](./README.md) 中的 **Deploy with Vercel** 按钮（自动挂载 Neon PostgreSQL 并注入 `DATABASE_URL`）；或手动 Import 仓库（若先不配 `DATABASE_URL`，站点外壳仍可打开并提示配置数据库连接，补齐环境变量后触发 Redeploy 即可完成建表与初始示例数据写入）。
2. 完成首次部署后，即可访问公开站点浏览自动写入的示例文章与站点资料。

### 第二步：开启 `/admin` 后台登录与加密根密钥

1. 拿到第一步的线上地址后，直接访问 **`https://<你的站点域名>/admin/login`**，页面内置了免 CLI 辅助工具，可直接复制准确的 **Callback URL**、按 GitHub 用户名查询 **`ADMIN_GITHUB_ID`**，以及一键生成 **`AUTH_SECRET`**。
2. 在 GitHub Developer Settings 创建一个 OAuth App，将回调地址设为：
   `https://your-site.vercel.app/api/auth/callback/github`
3. 在 Vercel 项目 **Settings -> Environment Variables** 中添加以下 4 个必需变量：
   - `GITHUB_CLIENT_ID`（Config）与 `GITHUB_CLIENT_SECRET`（Secret）
   - `ADMIN_GITHUB_ID`（数字账号 ID，可直接在 `/admin/login` 页面工具查出并复制）
   - `AUTH_SECRET`（Secret — 请固定保存，勿随每次部署改动，以免已入库加密的图床与 AI 凭据无法解密）
4. 触发一次 Redeploy，即可通过 `/admin` 登录后台在线写作与发布；登录后可在 `/admin/guide` 随时查阅使用手册与辅助工具。

### 第三步：按需在后台启用图床（S3 / R2）与 AI 写作助手

无需再前往 Vercel 修改环境变量，登录后台进入设置中心即可完成图形化配置与连通测试：
- **对象存储（`/admin/settings/storage`）**：填入任意 S3 兼容私有桶的 `Bucket`、`Region`（R2 填 `auto`）、`Endpoint URL`（R2 填 `https://<Account_ID>.r2.cloudflarestorage.com`，末尾不要带桶名）、`Access Key ID` 与 `Secret Access Key`，点击 `Test connection` 通过后保存；Vercel Serverless Functions 单次请求体受平台限制，单张图片建议控制在 **4.5 MB** 以内（自托管 VPS/Docker 上限为 `10 MB`）。
- **AI 供应商（`/admin/settings/agent`）**：在 OpenAI / Anthropic / Google 官方卡片或第三方自定义供应商卡片填写 Key、拉取模型并保存后，全站页头右上角即可使用 AI 侧边抽屉协助检索草稿、配图与改写。
