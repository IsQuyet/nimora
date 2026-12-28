# Nimora - 安装与部署指南

## 前置条件

- **Node.js >= 24**
- **Git**
- **GitHub 账号**（如需启用 `/admin` 后台管理）

---

## 本地开发配置

1. **克隆仓库并安装依赖**

   ```bash
   git clone https://github.com/IsQuyet/nimora.git
   cd nimora
   npm ci
   ```

   本地提交信息检查为可选项。需要启用时运行一次 `npm run hooks:install`，它会将当前仓库的 Git hooks 路径设为 `.githooks`。

2. **创建环境变量文件**

   ```bash
   cp .env.example .env.local
   ```

   **核心启动环境变量（`.env.example`）**

   | 变量名 | 示例 / 默认值 | 必填范围 | 说明 |
   | --- | --- | --- | --- |
   | `SITE_URL` | `https://example.com` | **自建生产构建必填**；本地开发与 Vercel 可留空 | 站点完整根地址（须 `http://` 或 `https://` 开头，不含尾斜杠或子路径）；本地留空默认 `http://localhost:3000`。 |
   | `DATABASE_URL` | `postgres://user:pass@host:5432/nimora` | **`serverless` 必填**；`self-hosted` 可选 | PostgreSQL 连接字符串（须 `postgres://` 或 `postgresql://` 开头）；`self-hosted` 留空使用 `${DATA_DIR}/pgdata` 嵌入式 PGlite。 |
   | `DATA_DIR` | 默认 `.data` | 仅 `self-hosted` 可选 | 本地持久化根目录（支持相对或绝对路径），统一存放 `pgdata/`、`media/` 与自动生成的 `auth-secret`。 |
   | `AUTH_SECRET` | `vQ7m9Kp2xR...=` | `serverless` 开启后台必填；`self-hosted` 留空自动生成 | 32 字节 Base64 随机密钥，用于会话签名及后台存储、AI、评论 Webhook 密钥入库加密（AES-256-GCM `v2 + AAD`）。 |
   | `AUTH_SECRET_PREVIOUS` | `oldKey1,oldKey2` | 可选（环境变量轮换过渡期使用） | 通过环境变量更换 `AUTH_SECRET` 时暂存旧主密钥（逗号分隔），`setup.ts` 会在启动/部署构建时自动将全库密文重加密为新主密钥，完成后移除即可（自托管留空文件模式可直接在 `/admin/settings/system` 原地热轮换）。 |
   | `GITHUB_CLIENT_ID` | `Ov23li8a9b...` | 登录后台必填 | GitHub OAuth App 的 Client ID。 |
   | `GITHUB_CLIENT_SECRET` | `9f8e7d6c5b...` | 登录后台必填 | GitHub OAuth App 的 Client Secret。 |
   | `ADMIN_GITHUB_ID` | `12345678` | 登录后台必填 | 唯一管理员的 GitHub 纯数字账号 ID。 |

   **进阶运维与 Docker Compose 可选变量**

   | 变量名 | 默认值 / 示例 | 适用场景 | 说明 |
   | --- | --- | --- | --- |
   | `NIMORA_DEPLOY_MODE` | 自动探测（自托管默认 `self-hosted`） | 非常规无盘平台可选 | 部署形态：`self-hosted`（有持久本地盘）或 `serverless`（无持久本地盘，Vercel 自动识别）。 |
   | `DATABASE_POOL_MAX` | `self-hosted` 默认 `10`，`serverless` 默认 `3` | 外部 PostgreSQL 调优可选 | 覆写 `pg` 连接池最大连接数。 |
   | `ALLOWED_DEV_ORIGINS` | 留空 | 本地局域网开发可选 | Next.js `next dev` 额外允许的来源（逗号分隔），仅开发环境生效。 |
   | `PORT` | `3000` | Docker Compose 可选 | 宿主机映射端口。 |
   | `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_DB` | 均默认 `nimora` | Docker Compose 可选 | `compose.yaml` 内置 PostgreSQL 17 容器的初始账号与库名。 |

3. **启动开发服务器**

   ```bash
   npm run dev
   ```

   `predev` 会自动执行 `npm run setup` 完成建表、迁移与示例数据初始化，访问 `http://localhost:3000` 即可预览站点。

4. **配置 GitHub OAuth（启用后台时）**

   访问 `http://localhost:3000/login`，按页面内的 4 步向导创建 GitHub OAuth App、查询数字账号 ID 并填入 `.env.local`，重启 `npm run dev` 后即可登录 `/admin`。

5. **后台设置与站内指引**

   登录 `/admin` 后进入 `/admin/settings` 完成站点资料、首页区块、对象存储（本地磁盘或 S3 / Cloudflare R2 / MinIO）与 AI 供应商配置；也可随时访问 **`/admin/guide`** 查看站内配置检查清单与密钥/ID 查询辅助工具。

---

## 数据管理与常用脚本

### 1. 数据目录与迁移

- **外部 PostgreSQL**（配置 `DATABASE_URL`）：业务数据、会话与加密后的存储/AI 凭据存入 PostgreSQL，媒体文件存入后台配置的对象存储。
- **本地单机模式**（留空 `DATABASE_URL`）：数据保存在 `DATA_DIR`（默认 `.data/`）：

```text
.data/
├── pgdata/           # 嵌入式 PGlite 数据库目录
├── auth-secret       # 自动生成的会话与加密根密钥
└── media/            # 本地转码后的 WebP 媒体文件
```

表结构位于 `modules/*/server/schema.ts`，更新代码后执行 `npm run setup`（生产使用 `npm run setup -- --production`）会应用 `./drizzle` 下的增量迁移。

### 2. 示例数据与内容导入导出

全新空库首次初始化时会导入 `content/` 下的默认站点资料（`site.json`）、示例文章（`blog/*.md`）与示例画廊（`gallery/`），后续可直接在后台管理。使用本地 PGlite 模式执行下方命令行脚本前，请先停止正在运行的 `npm run dev` / `npm start`（避免跨进程并发读写同一 PGlite 目录）：

- **批量导入 `content/blog/*.md` 并发布**（已存在 ID 自动跳过）：
  ```bash
  npm run db:import
  ```
- **单篇导入/导出 Markdown 文件**（以 front matter 中的 `id` 定位；导入写入草稿）：
  ```bash
  npm run db:post-file -- import ./path/to/article.md
  npm run db:post-file -- export <postId> ./out/article.md --published
  ```
  操作生产数据库时可在末尾加 `--production`。
- **后台界面导入**：登录后访问 `/admin/import` 上传 `.md` / `.markdown` 文件。

### 3. 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run setup` | 初始化数据库、执行 Drizzle 迁移并准备会话密钥（生产加 `-- --production`） |
| `npm run db:import` | 批量导入 `content/blog/` 下的文章为已发布状态 |
| `npm run db:post-file -- import <file>` | 将单个 Markdown 文件导入为草稿 |
| `npm run db:post-file -- export <postId> <output>` | 导出指定文章为 UTF-8 Markdown 文件（支持 `--published`、`--overwrite`） |
| `npm run media:migrate-s3` | 将本地 `.data/media` 中已就绪的 WebP 媒体按 SHA-256 校验并幂等批量迁移至已配置的 S3 / R2（支持 `--dry-run`） |
| `npm run db:generate` | 根据 Schema 变更生成 Drizzle PostgreSQL 迁移 |
| `npm test` / `npm run lint` / `npm run check-types` | 运行 Vitest 单元测试、ESLint 检查与 TypeScript 类型校验 |
| `npm run test:e2e` | 运行生产构建并执行 Playwright 端到端测试（需设置 `SITE_URL`） |

---

## 方案 A：单机 VPS 部署（Docker Compose / 裸机）

### Docker Compose

[compose.yaml](./compose.yaml) 同时启动 PostgreSQL 17 和 Nimora。使用 GHCR 镜像时，VPS 只需 `compose.yaml` 和 `.env`。首次部署可复制 `.env.example` 为 `.env`，设置 `SITE_URL`、后台登录变量和 `NIMORA_TAG`。已有部署请沿用原目录、项目名和环境变量，以复用数据卷。

| 发布来源（CI 验证通过后） | `NIMORA_TAG` |
| --- | --- |
| 推送到 `main` | `main` |
| Actions → CI → Run workflow，选择分支并勾选 `publish_image` | 分支名中的 `/` 换成 `-`，如 `feature-editor` |
| 每次发布 | `sha-` 加提交号前 7 位，如 `sha-a8f29c1` |

例如在 `.env` 写入 `NIMORA_TAG=feature-editor`，拉取该分支最近一次构建。分支须包含此工作流，转换后的名称须是有效镜像标签，避免重名；`latest` 和提交标签保留。PR 只验证。若同时勾选 `run_e2e`，端到端测试也须通过。

```bash
# 私有包先用有读取权限的账号执行 docker login ghcr.io
docker compose pull && docker compose up -d --no-build --pull never
```

切换或回退时修改 `.env` 中的 `NIMORA_TAG`，重新执行上述命令。提交标签便于定位，严格锁定产物请用镜像 digest。切换镜像不会回退数据库迁移，跨版本前先备份并确认数据兼容。

从源码构建时留空 `NIMORA_TAG`，Compose 用仓库内的 [Dockerfile](./Dockerfile) 构建，不拉取或覆盖 GHCR 镜像：

```bash
docker compose up -d --build
```

### 裸机 Node.js + 反向代理

1. 在 `.env.production.local` 或系统环境中配置 `SITE_URL` 及所需变量。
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
   建议使用 `systemd` 或 `pm2` 托管，并在 Nginx / Caddy 终止 HTTPS 后反代至 `127.0.0.1:3000`（透传 `Host`、`X-Forwarded-Proto` 与 `X-Forwarded-Host`）。

---

## 方案 B：Serverless 部署（以 Vercel 为例）

仓库自带 [vercel.json](./vercel.json)，构建阶段会自动执行 `npx tsx scripts/setup.ts --production && npm run build`：

1. **部署与挂库**：点击 [README](./README.md) 中的 **Deploy with Vercel** 按钮，按引导挂载 **Neon PostgreSQL**（自动注入 `DATABASE_URL`）并完成首次部署；上线后即可访问公开站点。
2. **开启 `/admin` 后台**：打开新站点的 **`https://<你的站点域名>/login`**，按页面内的 4 步向导取得 `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`ADMIN_GITHUB_ID` 与 `AUTH_SECRET`，添加到 Vercel 项目的 **Settings → Environment Variables**（`AUTH_SECRET` 需固定不变，避免已加密的数据库凭据无法解密），随后在 **Deployments** 触发一次 **Redeploy**。
3. **后台设置**：登录后进入 `/admin/settings` 配置站点信息（含可选新评论加密 Webhook）、S3 / R2 图床（R2 的 Region 填 `auto`，Endpoint 填 `https://<Account_ID>.r2.cloudflarestorage.com`；启用 R2 后浏览器自动去 EXIF 转 WebP 并通过 SigV4 预签名直传对象存储，支持最大 10 MB 单图，若未配桶 CORS 则自动回退服务端通道）与 AI 供应商。
