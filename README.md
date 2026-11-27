<img src="/public/cover.jpg" alt="Nimora 个人网站封面图" width="100%" />

Nimora 是一个面向个人创作、视觉展示与长期内容沉淀的 Next.js 个人网站，演进自 [ibelick/nim](https://github.com/ibelick/nim)，基于 React、Tailwind CSS、Motion、Drizzle ORM（PostgreSQL）、Better Auth 与 Vercel AI SDK 构建。统一以 PostgreSQL 为唯一数据库模型，支持**零配置本地开发（嵌入式 PGlite）**、**单机 VPS / Docker Compose** 与 **Vercel + Neon PostgreSQL 无服务器部署**。

## 核心能力

- **后台仪表盘（Overview）**：`/admin` 一览文章与草稿数量、媒体与画廊统计、存储/AI 就绪状态以及近期草稿与 Agent 运行摘要。
- **写作与版本体系（Posts）**：`/admin/posts` 支持在线 Markdown / GFM 编辑、代码高亮、目录导航与正文字段对比；本地浏览器（IndexedDB）持续保存恢复副本，服务端记录完整修订快照与历史回滚，草稿与已发布版本严格隔离，支持单篇导入导出。
- **媒体库与画廊（Media & Gallery）**：`/admin/media` 统一管理图片上传、文章配图 Markdown 引用、引用保护防误删与画廊上下架；上传自动校验像素并转码为无源元数据 WebP，公开 `/gallery` 支持保留原图比例展示、灯箱快捷键与 `/gallery/[id]` 独立分享页。
- **AI 写作助手（Agent Drawer）**：全站顶栏随时唤出侧边对话抽屉（自动感知当前阅读或编辑的文章上下文），工具读取站内草稿与媒体后可生成结构化改动 Diff，经作者人工审批确认才写入草稿并持久化会话与用量审计。
- **统一设置中心（Settings）**：`/admin/settings/*` 按模块拆分站点资料（`/site`，支持 `site.json` 导出导入）、首页策展（`/homepage`）、对象存储（`/storage`，本地磁盘或加密保存的 S3 / Cloudflare R2 / MinIO 凭据）与 AI 供应商（`/agent`，内置 OpenAI / Anthropic / Google 官方入口及任意第三方兼容供应商与模型清单），无需维护繁琐的集成环境变量。
- **开箱示例与可观察数据目录（`content/`）**：`content/site.json`、`content/blog/*.md` 与 `content/gallery/` 统一作为可读格式样本；全新空库首次初始化时自动完成一次性 Seed（删改后不再复活）。
- **跨内容站内搜索（Search）**：提供页头 `Ctrl/Cmd + K` 快捷检索弹窗与独立 `/search` 页面，同时检索已发布文章与画廊作品，支持中英文混排与高亮摘要。

## 快速开始

使用 **Node.js 24.x 或更高版本**，详细环境变量、GitHub OAuth 与多种部署说明请参阅 [安装指南](./INSTALLATION.md)。

```bash
git clone https://github.com/IsQuyet/nimora.git
cd nimora
npm ci
cp .env.example .env.local
npm run dev
```

`npm run dev` 会自动执行前置初始化（`npm run setup`）：未配置 `DATABASE_URL` 时，`self-hosted` 模式默认使用内置 PGlite 创建 `.data/pgdata`、执行 `./drizzle` PostgreSQL 迁移、生成 `.data/auth-secret`，并在空库首次初始化时一次性导入 `content/` 下的默认站点资料、示例文章与示例画廊。启动后访问 [http://localhost:3000](http://localhost:3000)。

- 如需在已有数据库中增量导入 `content/blog/*.md` 下的新文章（已存在 ID 自动跳过），可执行 `npm run db:import`。
- 开发模式下如需登录 `/admin` 后台，请先按 [安装指南](./INSTALLATION.md) 在 `.env.local` 配置 GitHub OAuth 环境变量；对象存储（S3/R2）与 AI 供应商直接在后台 `/admin/settings` 图形界面配置。

## 常用脚本

| 命令 | 说明 |
| --- | --- |
| `npm run setup` | 初始化 PostgreSQL（或本地 `.data/pgdata`）、执行 Drizzle 迁移并准备会话密钥（传入 `-- --production` 读取生产配置） |
| `npm run db:import` | 将 `content/blog/` 中登记的文章批量导入为已发布状态 |
| `npm run db:post-file -- import <file>` | 将本地 Markdown 文件按 front matter 中的 `id` 显式导入为草稿 |
| `npm run db:post-file -- export <postId> <output>` | 导出指定文章为 UTF-8 Markdown 文件（支持 `--published`、`--overwrite`） |
| `npm run db:generate` | 根据 `modules/*/server/schema.ts` 生成新的 Drizzle PostgreSQL 迁移 |
| `npm test` / `npm run lint` / `npm run check-types` | 运行 Vitest 单元测试、ESLint 边界与样式规范检查、TypeScript 类型校验 |
| `npm run test:e2e` | 运行生产构建并执行 Playwright 端到端测试（需设置 `SITE_URL`） |

## 部署方式

1. **Docker Compose / 单机 VPS**：内置 `compose.yaml`（PostgreSQL 17 + 应用容器）与零配置本地 `.data/pgdata` 模式，配合 Nginx / Caddy 反向代理即可运行。
2. **Vercel + Neon PostgreSQL（Serverless）**：点击下方按钮即可自动挂载 Neon PostgreSQL 并完成首次上线（无需先填 `SITE_URL`、Build Command 或 S3 / AI 密钥），上线后补齐后台登录环境变量，即可在 `/admin/settings` 界面配置 R2/S3 与 AI 供应商；具体步骤见 [安装指南](./INSTALLATION.md)。

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FIsQuyet%2Fnimora&project-name=nimora&repository-name=nimora&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%7D%5D)
