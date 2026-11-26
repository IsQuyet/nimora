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

2. **配置环境变量**

   复制示例配置到 `.env.local`（不入库）：

   ```bash
   cp .env.example .env.local
   ```

   各变量已按**能力分组与推荐配置顺序**整理在 [.env.example](./.env.example) 中：

   | 分组 | 变量名 | 必填范围 | 说明 |
   | --- | --- | --- | --- |
   | `[1/6]` 站点与部署 | `SITE_URL` | **自建生产构建必填**；本地开发与平台兼容层环境可留空 | 必须是完整的 HTTP 或 HTTPS 站点根地址（例如 `https://example.com`），不能带子路径、查询参数、片段或认证信息；本地开发默认 `http://localhost:3000`。 |
   | `[1/6]` 站点与部署 | `NIMORA_DEPLOY_MODE` | 可选 | 部署形态：`self-hosted`（有持久本地盘，默认）或 `serverless`（无持久本地盘，平台兼容层可自动识别已知无服务器平台）。 |
   | `[2/6]` 数据库与目录 | `DATABASE_URL` | **`serverless` 必填**；`self-hosted` 可选 | PostgreSQL 连接字符串（`postgres://...` 或 `postgresql://...`）。`self-hosted` 留空时使用嵌入式 PGlite；`serverless` 未配置时站点外壳仍可打开并提示待配置数据库。 |
   | `[2/6]` 数据库与目录 | `DATABASE_PATH` | 可选，默认 `.data/pgdata` | 仅在 `self-hosted` 且留空 `DATABASE_URL` 时生效，指定本地 PGlite 数据目录路径。 |
   | `[2/6]` 数据库与目录 | `DATA_DIR` | 可选，默认取 `dirname(DATABASE_PATH)` | 仅在 `self-hosted` 生效，用于保存本地媒体文件 `media/` 与自动生成的 `auth-secret`。 |
   | `[3/6]` 管理员认证 | `AUTH_SECRET` | `serverless` 开启后台登录必填；`self-hosted` 留空自动生成 | Better Auth 会话签名密钥。 |
   | `[3/6]` 管理员认证 | `GITHUB_CLIENT_ID` | 登录后台必填 | GitHub OAuth App 的 Client ID。 |
   | `[3/6]` 管理员认证 | `GITHUB_CLIENT_SECRET` | 登录后台必填 | GitHub OAuth App 的 Client Secret。 |
   | `[3/6]` 管理员认证 | `ADMIN_GITHUB_ID` | 登录后台必填 | 唯一管理员的 **GitHub 数字账号 ID**（不是用户名，也不是上面的 Client ID）。 |
   | `[4/6]` 媒体存储 | `S3_BUCKET` | **`serverless` 开启图片必填**；`self-hosted` 可选 | 设置后启用 S3 / Cloudflare R2 / MinIO 媒体后端；`self-hosted` 留空走 `DATA_DIR/media/`，`serverless` 留空则禁用图片上传。 |
   | `[4/6]` 媒体存储 | `S3_REGION` | 可选，默认 `auto` | S3 Region（Cloudflare R2 填写 `auto`）。 |
   | `[4/6]` 媒体存储 | `S3_ENDPOINT` | R2 / MinIO 等自定义兼容服务必填 | S3 兼容服务 Endpoint（例如 `https://<accountid>.r2.cloudflarestorage.com`，末尾不要带桶名）。 |
   | `[4/6]` 媒体存储 | `S3_ACCESS_KEY_ID` | 设置 `S3_BUCKET` 时必填 | 对象存储 Access Key ID。 |
   | `[4/6]` 媒体存储 | `S3_SECRET_ACCESS_KEY` | 设置 `S3_BUCKET` 时必填 | 对象存储 Secret Access Key。 |
   | `[4/6]` 媒体存储 | `S3_KEY_PREFIX` | 可选，默认 `media` | 对象存储键前缀，最终对象路径为 `<prefix>/<id>.<ext>`。 |
   | `[4/6]` 媒体存储 | `S3_FORCE_PATH_STYLE` | 可选，默认 `false` | 设为 `true` 可强制使用路径风格寻址（部分自建 MinIO 需要）。 |
   | `[5/6]` AI 写作助手 | `AI_PROTOCOL` | 可选，默认 `openai-responses` | 消息协议格式：`openai-responses`（Responses API）、`openai-chat`（Chat Completions，适合多数 OpenAI 兼容网关）、`anthropic`（Claude 协议）或 `google`（Gemini 协议）。 |
   | `[5/6]` AI 写作助手 | `AI_BASE_URL` | 可选 | 自定义兼容端点 URL（如中转或自建网关地址）；留空使用对应协议的官方默认地址（向下兼容 `OPENAI_BASE_URL`）。 |
   | `[5/6]` AI 写作助手 | `AI_API_KEY` | 开启 Agent 能力必填 | 启用 `/admin/agent` 与全站顶栏 Agent 抽屉所需的 API Key（向下兼容 `OPENAI_API_KEY`）；留空不影响博客、画廊与媒体核心功能。 |
   | `[5/6]` AI 写作助手 | `AI_MODEL` | 可选 | 默认调用的模型名称（未填时按协议回退为 `gpt-4.1-mini` / `claude-sonnet-4-5` / `gemini-2.5-flash`，向下兼容 `OPENAI_MODEL`）。 |
   | `[5/6]` AI 写作助手 | `TOOL_APPROVAL_SECRET` | 可选 | Agent 保存草稿前人工审批令牌的 HMAC 签名密钥；留空时自动由 `AUTH_SECRET` 派生。 |
   | `[6/6]` 开发与容器 | `ALLOWED_DEV_ORIGINS` | 可选 | Next.js 开发服务器额外允许的来源（逗号分隔，适合局域网或反向代理本地联调）。 |

3. **配置 GitHub OAuth 回调地址**

   在 GitHub Settings → Developer settings → OAuth Apps 中创建应用：
   - **Homepage URL**：填写你的站点根地址（本地开发为 `http://localhost:3000`，生产环境为 `SITE_URL`）。
   - **Authorization callback URL**：必须填写为：
     ```text
     <SITE_URL>/api/auth/callback/github
     ```
     例如本地开发填写 `http://localhost:3000/api/auth/callback/github`，正式站填写 `https://example.com/api/auth/callback/github`。
   - **获取数字账号 ID**：可通过 `https://api.github.com/users/<你的用户名>` 返回 JSON 中的 `id` 字段获取数字 ID，填入 `ADMIN_GITHUB_ID`。

4. **启动开发服务器**

   ```bash
   npm run dev
   ```

   `predev` 钩子会自动执行 `npm run setup`，完成建库、执行 `./drizzle` 下所有 PostgreSQL 迁移并准备会话密钥。访问 `http://localhost:3000` 即可浏览站点。

5. **站点与个人资料配置**

   默认站点信息与示例个人资料位于 [content/site.json](./content/site.json)，会在全新空库首次初始化时一次性写入数据库。之后无需改源码，登录 `/admin/site` 即可直接编辑站点名称、简介、社交链接、Projects 与 Work Experience（支持随时导出或导入 `site.json`）；首页各区块顺序与精选条目的显示开关在 `/admin/home` 控制。

---

## 数据持久化、迁移与导入

### 1. 数据库与目录结构

- **远程 / 容器化 PostgreSQL 模式**（设置 `DATABASE_URL`）：业务与认证数据全部存储在目标 PostgreSQL 实例；若同时配置 `S3_BUCKET` 与 `AUTH_SECRET`，容器/函数节点自身完全无状态。
- **零依赖单机模式**（留空 `DATABASE_URL`）：数据统一落地在 `DATA_DIR`（默认为 `.data/`）：

```text
<持久化目录>/
├── pgdata/           # 嵌入式 PostgreSQL（PGlite）数据目录
├── auth-secret       # 首次初始化自动生成的 Better Auth 会话签名密钥
└── media/            # 经过校验与 WebP 转码后的站内媒体文件
```

- **Drizzle 迁移**：数据库表结构定义于 `modules/*/server/schema.ts`。更新代码后运行 `npm run setup`（生产使用 `npm run setup -- --production`）会按 `./drizzle` 顺序应用增量 PostgreSQL 迁移。`npm run dev` 与 `npm start` 都会通过 `predev` / `prestart` 自动触发该脚本。

### 2. 一次性示例初始化（Bootstrap Seed）与显式导入导出

仓库内的 `content/` 目录同时作为人类可读的数据格式文档与首次空库初始化数据源：
- `content/site.json`：默认站点信息、个人资料、Projects 与 Work Experience（`nimora-site/v1`）。
- `content/blog/*.md`：带 YAML front matter（`id`、`title`、`description`、`format: nimora-post/v1`）的示例文章。
- `content/gallery/`：示例图片与 `gallery.json` 元数据清单（仅在具备持久化本地盘或配置了 `S3_BUCKET` 时自动初始化）。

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

平台兼容层会在 `serverless` 形态下统一执行无持久盘约束，并自动对接受支持平台的默认域名。下面以自带 [vercel.json](./vercel.json) 的 Vercel 为例（会在构建时执行 `npx tsx scripts/setup.ts --production && npm run build`）：

### 第一步：部署与挂载 PostgreSQL

1. 点击 [README](./README.md) 中的 **Deploy with Vercel** 按钮（自带免费 Neon PostgreSQL 集成，自动注入 `DATABASE_URL`）；或手动 Import 仓库（若先不配 `DATABASE_URL`，站点外壳仍可打开并提示配置数据库连接，补齐环境变量后触发 Redeploy 即可完成建表与初始示例数据写入）。
2. 完成数据库配置并上线后，即可浏览带示例文章与站点资料的公开站（在配置 `S3_BUCKET` 前，后台图片上传保持关闭，不会写入临时本地盘）。

### 第二步：按需开启 `/admin` 后台登录

1. 拿到第一步的线上地址（例如 `https://your-site.vercel.app`）后，在 GitHub Developer Settings 创建一个 OAuth App，将回调地址设为：
   `https://your-site.vercel.app/api/auth/callback/github`
2. 在 Vercel 项目 **Settings -> Environment Variables** 中补充：
   - `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`ADMIN_GITHUB_ID`（数字账号 ID 可通过上文 `https://api.github.com/users/<用户名>` 查询）
   - `AUTH_SECRET`（全平台通用生成命令：`node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`）
3. 触发一次 Redeploy，即可通过 `/admin` 登录后台在线写作与发布。

### 第三步：按需开启图片上传与画廊（任意 S3 兼容对象存储）

仅需在需要在线上传图片时配置；不配置不影响浏览公开页面和纯文本文章撰写。支持 Cloudflare R2、AWS S3、MinIO 等标准 S3 协议私有桶（站点通过 `/media/[id]` 校验草稿/发布权限后再转发图像字节，无需开启桶的公开访问）：
- `S3_BUCKET`、`S3_REGION`（R2 填 `auto`）、`S3_ENDPOINT`（R2 填 `https://<Account_ID>.r2.cloudflarestorage.com`，末尾**不要带桶名**）、`S3_ACCESS_KEY_ID`、`S3_SECRET_ACCESS_KEY`
- 在 Vercel Serverless Functions 环境下，受平台单次请求体上限约束，单张图片建议控制在 **4.5 MB** 以内（自托管 VPS/Docker 上限为 `10 MB`）。
