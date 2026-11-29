# Nimora 开发路线与架构约定

> 本文件同步了本项目的核心架构决策、产品语义与后续演进路线，作为仓库内的轻量参考，避免切换工具或新开会话后上下文丢失。

## 一、核心架构与产品约定

1. **模块划分与依赖方向**（由 `eslint.config.mjs` 的 `moduleTiers` 强制检查）
   - 顶层按能力划分为 `modules/auth`、`modules/markdown`、`modules/media`、`modules/posts`、`modules/gallery`、`modules/search`、`modules/comments`、`modules/site`、`modules/agent`。
   - `lib/` 与 `components/` 不认识具体业务；模块内 `server/` 仅在服务端运行，浏览器端只能通过 `server/actions/` 调用；同层模块互不引用。
   - 新增内容栏目或 Agent 能力时按 `modules/<能力>/` 建模块并登记到 `eslint.config.mjs` 分层中，跨内容能力放在内容模块之上的一层。

2. **设计语言与布局规范**
   - 公开页与管理后台属于同一网站，共享视觉体系与组件（shadcn + Motion），不另起一套后台风格。
   - 全站采用“铺满视口的页头/页脚 + 最宽 1200px 的 12 列画布 + 页面声明版式（概览 / 阅读 / 列表-详情 / 工作区 / 聚焦）”。
   - 断点按窗口尺寸等级设定（`sm` 600 / `md` 840 / `lg` 1200 / `xl` 1600）；颜色统一使用 `app/globals.css` 中的语义变量，由 ESLint 禁止在界面代码里直接写色板字面色。
   - 导航遵循唯一性规则：同一栏目任一时刻只在一处显示（桌面页头放精选栏目，其余与手机端全部栏目进左侧抽屉）。

3. **写作、修订与媒体边界**
   - 文章 ID 统一使用系统生成的 UUID，修改标题不改变文章地址；文件导入仅按元数据 `id` 决定覆盖目标草稿，不直接发布（格式契约 `nimora-post/v1`）。
   - 本机（IndexedDB）持续保存写作恢复副本（含离线编辑与多标签隔离），服务端内容与修订历史只由保存、导入、恢复历史、发布等明确动作改变；每条修订保存完整快照，恢复只追加新修订。
   - 未发布图片仅管理员可读；发布时由 `remark-rehype` 解析实际引用的站内图片并登记到 `post_publication_media`。

4. **认证、存储与平台兼容层**
   - 首版采用 GitHub 单管理员登录（Better Auth + PostgreSQL 会话，按 `ADMIN_GITHUB_ID` 授权），后续扩展普通登录用户用于分配受控免费额度；表结构与迁移统一由 Drizzle PostgreSQL schema（`modules/*/server/schema.ts` + `./drizzle`）管理。
   - **最小启动环境变量原则（只需数据库与登录/加密锚点）**：
     - 由 `lib/server/platform.ts` 统一区分 `self-hosted`（有持久本地盘）与 `serverless`（无持久本地盘）并隔离具体平台环境变量。
     - 启动阶段真正强依赖的外部配置收敛为**数据库与身份/加密锚点**：`self-hosted` 支持零配置本地 `.data/`（嵌入式 PGlite、媒体存储、会话密钥）；`serverless` 只需配置 `DATABASE_URL`、登录鉴权与根密钥 `AUTH_SECRET`（未配置数据库时首页与各公开入口展示明确的待配置提示，不伪造静态内容）。
     - **外接第三方服务配置入库计划**：R2/S3 对象存储连接参数（媒体文件本身仍存 R2/S3 或本地盘，入库的是连接配置）与 AI 供应商配置均不再长期依赖大量环境变量，统一由服务端加密入库并通过管理后台图形化配置、热生效。
   - **`content/` 可观察数据结构与一次性 Seed**：`content/site.json`（`nimora-site/v1`）、`content/blog/*.md`（`nimora-post/v1`）与 `content/gallery/`（`nimora-gallery/v1`）在全新空库首次初始化时一次性写入数据库（由 `site_settings.bootstrap_seed` 标记防复活），日常作为人类可读样本与导入导出格式。

5. **当前阶段开发原则**
   - 当前仍处于自用与架构演进期（`0.1.0`），优先保持代码与数据库基线简洁干净，不提前背负冗余的外部兼容双轨。
   - 涉及数据库结构变动与迁移时先明确方案再执行；每类改动独立通过 `lint`、`check-types`、单元测试与 Playwright 端到端测试。

---

## 二、已完成阶段

- [x] **P0：收口与模块化重构**：文章 UUID 契约、Server Action 统一包装、ESLint 模块依赖边界与语义颜色约束。
- [x] **P1：媒体能力、Gallery 与首页策展**：`/admin/media` 引用保护、WebP 转码与本地/S3 双后端；`/gallery` 灯箱与 `/admin/settings/homepage` 首页策展。
- [x] **P2：跨内容站内搜索**：`modules/search/` 全站检索（`Ctrl/Cmd+K` 与 `/search`）。
- [x] **P3：独立建仓与纯数据库驱动底座**：脱离上游 fork 独立建仓 `IsQuyet/nimora`；落地平台兼容层 `lib/server/platform.ts`、`site_settings` / `site_entries` 入库与 `/admin/settings/site`、动态 `generateMetadata()`、以及 `content/` 目录自动发现与一次性 Bootstrap Seed。

---

## 三、下一阶段开发路线（配置入库、后台重整与线上闭环）

### Phase 1：本地完整测试收口
- [x] 完成全量 Vitest（90 文件 / 687 用例）与 Playwright `npm run test:e2e`（81 项通过，1 项截图脚本跳过）回归验证。
- [ ] 本地启动 `npm run dev` 完成站点资料、Markdown 示例渲染与画廊灯箱的直观体验确认。

### Phase 2：第三方集成配置入库 & 后台信息架构重整
- [x] **服务端统一密钥加密基础设施**：基于 `AUTH_SECRET`（`getAuthSecret()`）派生 AES-256-GCM 加密能力，第三方 Secret（R2/S3 `secretAccessKey`、AI `apiKey`）统一加密落库，后台接口只进不出（仅返回脱敏状态，不回传明文）。
- [x] **`/admin` 后台信息架构重整（仪表盘 + 独立文章入口 + 合并媒体画廊 + 统一设置中心，4 个一级入口）**：
  - **`Overview`（`/admin`）**：后台仪表盘总览——聚合文章/草稿/媒体与画廊统计、数据库/R2 存储/AI 供应商就绪状态（未配置时直达对应设置页）、最近草稿快捷入口与 `agent_runs` 近期用量摘要。
  - **`Posts`（`/admin/posts`，统一 `/admin/posts/*` 与 `/admin/import`）**：独立文章管理列表、草稿、修订历史与导入导出（对应 `posts*` 7 张表）。
  - **`Media`（`/admin/media`）**：合并原 Media 与 Gallery 后台管理，统一承载图片资产上传、复制文章配图 Markdown、画廊作品发布与孤儿资产清理（对应 `media_assets` + `gallery_items`）。
  - **`Settings`（`/admin/settings/*`）**：统一配置中心，按模块拆分子路由（**彻底分离站点内容资料与系统底层集成**）：
    - `/admin/settings/site`：站点基础信息、作者简介、社交链接、项目/经历、JSON 导入导出（`site_settings` + `site_entries`）。
    - `/admin/settings/homepage`：首页板块顺序、显隐与精选策略（`site_home_sections` + `site_home_items`）。
    - `/admin/settings/storage`：R2 / S3 存储连接参数、加密密钥与连接测试（媒体文件仍存 R2/S3 或本地盘；**彻底移除 `S3_*` 环境变量**）。
    - `/admin/settings/agent`：多 AI 供应商维护、加密 `apiKey`、拉取 `/models`、协议兼容开关（如 `openai-responses` 无状态 `store: false`、自定义推理模型 `reasoning.encrypted_content` 标记）、抽屉精选模型清单与 `agent_runs` 审计（**彻底移除 `AI_*` 环境变量**，同步更新 `AGENTS.md`）。
- [x] **取消重复聊天页，全站对话收口到侧边抽屉**：移除 `/admin/agent` 聊天室页面（仅保留侧边抽屉作为全站对话入口）。
- [x] **取消短步数硬截断，确立额度与安全边界（不做 Web BYOK）**：
  - [x] 移除 `ADMIN_AGENT_MAX_STEPS = 6` 类人为短步数限制，仅保留防死循环熔断上限（40 步）。
  - [x] 放弃访客网页端自带 Key（BYOK，规避浏览器 `localStorage` XSS 泄密与中转信任问题）；已基于 PostgreSQL 原子配额与 90s 单并发短锁实现站长可控的访客只读 AI 对话与免费额度（`/admin/settings/agent` 开关、模型 `publicEnabled` 白名单与用户封禁）。
  - [x] 延续站内工具只读隔离与 `save_post_draft` 基于 `post_revisions` 的 HMAC 人工审批边界。
- [x] **原生纯文本评论与精选可见性治理（`modules/comments` + `/admin/comments`）**：
  - [x] 三层身份（访客 / GitHub 普通登录用户 / 管理员），支持扁平两级讨论与 `@被回复人` 语义标记（`replyToUserId`），纯文本无附件，默认 `pending` 仅本人与管理员即时可见、管理员精选后公开，配套防刷限流与用户封禁控制。
- [x] **全站 i18n、交互抛光与统一就地写作工作台**：
  - [x] 服务端 Cookie + `Accept-Language` + 站点默认语言零闪烁双语解析（`lib/i18n/` 中英强类型词典 + 顶栏 `LocaleMenu`），覆盖全站页面、Server Action、API 限额报错、本地化日期与 AI 对话语言协同。
  - [x] 模型列表刷新严格收口到后台 `/admin/settings/agent`，前后台对话模型选择器仅保留只读搜索与切换；移除未鉴权管理导航闪现及普通用户文章/画廊越权操作入口，升级字号阶梯与触控点击区域，危险操作统一使用 `<AlertDialog>` 二次确认。
  - [x] 升级 CodeMirror 6 编辑器（格式工具栏、快捷键、行首 `/` 块菜单、KaTeX `$$...$$` / Mermaid / Alert / 表格实时排版、Split/Preview 切换与拖拽粘贴传图），并以同一 `PostEditor` 内核打通 `/blog/[id]` 按需就地编辑与 `/admin/posts/*` 完整工作台，实时同步未保存草稿上下文到 AI 抽屉。

### Phase 3：线上真实环境闭环验收
- [x] 已绑定 Vercel 与 `IsQuyet/nimora`（生产分支 `main`），并完成多轮生产部署（均 Ready）。
- [x] 在空白 Neon 库（`nimora-db`）完成首次建表与 Bootstrap Seed 自动触发验证（写入示例文章 2 篇，未配存储时画廊跳过）。
- [ ] 仅配置最小启动环境变量（`DATABASE_URL`、GitHub OAuth、`AUTH_SECRET`、`ADMIN_GITHUB_ID`——已完成并验证 `/admin/login` 切换），随后在 `/admin/settings` 图形界面完成 R2 存储与 AI 供应商配置及连通测试。
- [ ] 在真实域名与真机环境下验收登录、媒体上传、侧边抽屉 Agent 对话及中文输入法（IME）编辑器交互。
