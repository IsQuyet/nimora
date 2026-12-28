<img src="./public/cover.jpg" alt="Nimora 个人网站封面图" width="100%" />

[![CI](https://github.com/IsQuyet/nimora/actions/workflows/ci.yml/badge.svg)](https://github.com/IsQuyet/nimora/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/IsQuyet/nimora)](./LICENSE)
[![Node.js >=24](https://img.shields.io/badge/node-%3E%3D24-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![Next.js 16](https://img.shields.io/badge/Next.js-16-000000?logo=next.js&logoColor=white)](https://nextjs.org)

**在线预览：[nimora-murex.vercel.app](https://nimora-murex.vercel.app)**

Nimora 是一个极简个人网站与独立出版平台，演进自 [ibelick/nim](https://github.com/ibelick/nim)，基于 Next.js、React、Tailwind CSS、Motion、Drizzle ORM（PostgreSQL）、Better Auth 与 Vercel AI SDK 构建。统一采用 PostgreSQL 数据模型，既可零配置在本地用内置 PGlite 跑通，也支持 Docker Compose 自建或 Vercel + Neon 无服务器部署。

## 核心能力

- **纯 Tiptap 3 写作与就地编辑体系**：`/admin/posts` 与已发布文章页 `/blog/[id]` 共用同一纯 Tiptap 3（ProseMirror）所见即所得编辑器内核，支持格式工具栏、`/` 块命令菜单、Markdown 粘贴自动转富文本、一键复制 Markdown、KaTeX / Mermaid（保存与发布时预渲染双主题静态 SVG，阅读页 0KB 运行时与 0 布局抖动）/ Alert 实时渲染、拖拽粘贴传图、IndexedDB 本地防丢、AST 语义块级 Diff 与带锚点保留裁剪的服务端修订历史，草稿与已发布内容严格隔离。
- **双语国际化（中 / 英）与通用偏好设置**：基于 Cookie 与 `Accept-Language` 的零闪烁 SSR i18n，全端通过顶栏调色盘偏好入口（桌面 Popover / 移动底部 Sheet）统一管理可扩展语言选择器、明暗主题、OKLCH 强调色与减弱动效。
- **媒体库与画廊**：`/admin/media` 统一处理图片上传、去元数据 WebP 转码、S3 / Cloudflare R2 SigV4 预签名浏览器直传（绕开 Serverless 请求体上限）、文章引用防误删与公开 `/gallery` 原图比例展示与灯箱浏览。
- **评论精选治理与异步通知**：GitHub 登录用户可在文章页纯文本留言或 `@` 回复，默认仅本人与作者可见、经后台精选后对全站公开；支持在 `/admin/settings/system` 配置可选加密 Webhook 接收新待审评论异步提醒。
- **AI 写作与零门禁断路器公开助手**：全站顶栏唤出侧边对话抽屉，实时感知编辑器未保存草稿上下文与阅读上下文；管理员端可经人工 AST 块级 Diff + HMAC 审批安全写入草稿；公开端开启后向访客免登录开放只读问答，配套每步 `onStepEnd` 增量记账与全站每日预算触顶自动跳闸保险丝。
- **物理默认拒绝与后台可视化设置中心**：后台页面通过 Route Group（`(protected)`）与 `proxy.ts` 实施物理默认拒绝隔离，`/admin/settings` 按安全边界拆分为站点与首页（`site`）、全站偏好（`preferences`）、智能体策略（`agent`）、账号权限（`access`）与系统凭据（`system`），并附带站内配置指引页 `/admin/guide`；S3 / Cloudflare R2 图床、评论 Webhook 与多供应商 AI Key 均通过 `AUTH_SECRET`（AES-256-GCM `v2 + AAD`）加密存入数据库，并支持环境变量部署自动迁移与自托管本地密钥一键热轮换。
- **跨内容站内检索**：提供 `Ctrl/Cmd + K` 快捷搜索弹窗与 `/search` 页面，支持 SQL 相关性加权召回，同时检索文章与画廊作品。

## 部署与运行

### 1. 一键部署（Vercel + Neon PostgreSQL）

点击下方按钮即可自动挂载 Neon PostgreSQL、初始化示例内容并上线公开站点；部署后再访问新站点的 `/login`，页面内自带完整的 GitHub OAuth 4 步向导与变量生成工具，按提示补齐 4 个登录环境变量并触发一次重新部署即可开启后台。

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FIsQuyet%2Fnimora&project-name=nimora&repository-name=nimora&stores=%5B%7B%22type%22%3A%22integration%22%2C%22integrationSlug%22%3A%22neon%22%2C%22productSlug%22%3A%22neon%22%7D%5D)

### 2. 本地开发与 Docker 自部署

- **本地零配置启动**（需要 Node.js 24+，未配置 `DATABASE_URL` 时自动使用本地 PGlite 与 `content/` 示例数据）：

  ```bash
  git clone https://github.com/IsQuyet/nimora.git
  cd nimora
  npm ci
  npm run dev
  ```

  本地提交信息检查（可选，启用一次）：`npm run hooks:install`。

- **Docker Compose 部署**（内置 PostgreSQL 17）：

  ```bash
  cp .env.example .env
  # 在 .env 中填写 SITE_URL、后台登录变量和已发布的 NIMORA_TAG
  docker compose pull && docker compose up -d --no-build --pull never
  # 或在源码目录构建：NIMORA_TAG=local docker compose up -d --build
  ```

> 完整的环境变量说明、VPS 裸机反代配置、文章批量/单篇导入导出与常用开发脚本清单，请查阅 **[安装与部署指南](./INSTALLATION.md)**。

## 许可证

本项目以 [MIT License](./LICENSE) 开源。
