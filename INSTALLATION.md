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

2. **创建环境变量文件**

   ```bash
   cp .env.example .env.local
   ```

   **站点与部署**

   | 变量名 | 示例 / 可选值 | 必填范围 | 说明 |
   | --- | --- | --- | --- |
   | `SITE_URL` | `https://example.com` | **自建生产构建必填**；本地开发与 Vercel 可留空 | 站点完整根地址（须 `http://` 或 `https://` 开头，不含尾斜杠或子路径）；本地留空默认 `http://localhost:3000`。 |
   | `NIMORA_DEPLOY_MODE` | `self-hosted` / `serverless` | 可选 | 部署形态：`self-hosted`（有持久本地盘，默认）或 `serverless`（无持久本地盘）。 |

   **数据库与本地目录**

   | 变量名 | 示例 / 可选值 | 必填范围 | 说明 |
   | --- | --- | --- | --- |
   | `DATABASE_URL` | `postgres://user:pass@host:5432/nimora` | **`serverless` 必填**；`self-hosted` 可选 | PostgreSQL 连接字符串（须 `postgres://` 或 `postgresql://` 开头）；`self-hosted` 留空使用嵌入式 PGlite。 |
   | `DATABASE_PATH` | `.data/pgdata` | 可选，默认 `.data/pgdata` | 仅在 `self-hosted` 且留空 `DATABASE_URL` 时生效，指定本地 PGlite 数据目录。 |
   | `DATA_DIR` | `/app/.data` | 可选，默认取 `dirname(DATABASE_PATH)` | 仅在 `self-hosted` 生效，存放本地媒体文件 `media/` 与自动生成的 `auth-secret`。 |

   **管理员登录与凭据加密**

   | 变量名 | 示例 / 可选值 | 必填范围 | 说明 |
   | --- | --- | --- | --- |
   | `AUTH_SECRET` | `vQ7m9Kp2xR...=` | `serverless` 开启后台必填；`self-hosted` 留空自动生成 | 32 字节 Base64 随机密钥，用于会话签名及后台存储、AI、评论 Webhook 密钥入库加密（AES-256-GCM `v2 + AAD`）。 |
   | `AUTH_SECRET_PREVIOUS` | `oldKey1,oldKey2` | 可选（密钥轮换过渡期使用） | 轮换 `AUTH_SECRET` 时暂存旧主密钥（逗号分隔），供自动回退解密；在后台 `/admin/settings/agent` 点击一键重加密或运行 `npm run db:reencrypt` 清零历史密文后即可移除。 |
   | `GITHUB_CLIENT_ID` | `Ov23li8a9b...` | 登录后台必填 | GitHub OAuth App 的 Client ID。 |
   | `GITHUB_CLIENT_SECRET` | `9f8e7d6c5b...` | 登录后台必填 | GitHub OAuth App 的 Client Secret。 |
   | `ADMIN_GITHUB_ID` | `12345678` | 登录后台必填 | 唯一管理员的 GitHub 纯数字账号 ID。 |
   | `TOOL_APPROVAL_SECRET` | `H3n8wL4zQp...=` | 可选 | Agent 草稿审批令牌的 HMAC 签名密钥；留空时由 `AUTH_SECRET` 自动派生（单独配置可在轮换 `AUTH_SECRET` 时保持进行中的审批有效）。 |

   **本地调试与反向代理**

   | 变量名 | 示例 / 可选值 | 必填范围 | 说明 |
   | --- | --- | --- | --- |
   | `ALLOWED_DEV_ORIGINS` | `192.168.1.10,dev.example.com` | 可选 | Next.js 开发服务器额外允许的来源（逗号分隔），适用于局域网或反代联调。 |
   | `TRUST_PROXY` | `1` | 自托管反代可选 | 自托管位于 Nginx/Caddy 等可信反代之后时设为 `1`，用于从 `X-Forwarded-For` 最右一跳提取公开 AI 事后审计来源 IP。 |
   | `TRUST_PROXY_IP_HEADER` | `cf-connecting-ip` | 可选 | 显式指定受信任代理注入的客户端真实 IP 请求头名称（优先级最高）。 |

3. **启动开发服务器**

   ```bash
   npm run dev
   ```

   `predev` 会自动执行 `npm run setup` 完成建表、迁移与示例数据初始化，访问 `http://localhost:3000` 即可预览站点。

4. **配置 GitHub OAuth（启用后台时）**

   访问 `http://localhost:3000/admin/login`，按页面内的 4 步向导创建 GitHub OAuth App、查询数字账号 ID 并填入 `.env.local`，重启 `npm run dev` 后即可登录 `/admin`。

5. **后台设置**

   登录 `/admin` 后进入 `/admin/settings` 完成站点资料、首页区块、对象存储（本地磁盘或 S3 / Cloudflare R2 / MinIO）与 AI 供应商配置。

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

全新空库首次初始化时会导入 `content/` 下的默认站点资料（`site.json`）、示例文章（`blog/*.md`）与示例画廊（`gallery/`），后续可直接在后台管理。命令行操作：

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
| `npm run db:reencrypt` | 使用当前主 `AUTH_SECRET` 将全库历史 `v1` 或旧密钥密文重加密为 `v2 + AAD`（支持 `--force`） |
| `npm run media:migrate-s3` | 将本地 `.data/media` 中已就绪的 WebP 媒体按 SHA-256 校验并幂等批量迁移至已配置的 S3 / R2（支持 `--dry-run`） |
| `npm run db:generate` | 根据 Schema 变更生成 Drizzle PostgreSQL 迁移 |
| `npm test` / `npm run lint` / `npm run check-types` | 运行 Vitest 单元测试、ESLint 检查与 TypeScript 类型校验 |
| `npm run test:e2e` | 运行生产构建并执行 Playwright 端到端测试（需设置 `SITE_URL`） |

---

## 方案 A：单机 VPS 部署（Docker Compose / 裸机）

### Docker Compose

仓库自带 [Dockerfile](./Dockerfile) 与 [compose.yaml](./compose.yaml)（PostgreSQL 17 + Nimora）：

```bash
cp .env.example .env
# 编辑 .env，填写 SITE_URL 及后台登录环境变量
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
2. **开启 `/admin` 后台**：打开新站点的 **`https://<你的站点域名>/admin/login`**，按页面内的 4 步向导取得 `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`ADMIN_GITHUB_ID` 与 `AUTH_SECRET`，添加到 Vercel 项目的 **Settings → Environment Variables**（`AUTH_SECRET` 需固定不变，避免已加密的数据库凭据无法解密），随后在 **Deployments** 触发一次 **Redeploy**。
3. **后台设置**：登录后进入 `/admin/settings` 配置站点信息（含可选新评论加密 Webhook）、S3 / R2 图床（R2 的 Region 填 `auto`，Endpoint 填 `https://<Account_ID>.r2.cloudflarestorage.com`；启用 R2 后浏览器自动去 EXIF 转 WebP 并通过 SigV4 预签名直传对象存储，支持最大 10 MB 单图，若未配桶 CORS 则自动回退服务端通道）与 AI 供应商。
