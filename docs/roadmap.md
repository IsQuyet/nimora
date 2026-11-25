# Nimora 开发路线与架构约定

> 本文件同步了本项目的核心架构决策、产品语义与后续演进路线，作为仓库内的轻量参考，避免切换工具或新开会话后上下文丢失。

## 一、核心架构与产品约定

1. **模块划分与依赖方向**（由 `eslint.config.mjs` 的 `moduleTiers` 强制检查）
   - 顶层按能力划分为 `modules/auth`、`modules/markdown`、`modules/media`、`modules/posts`、`modules/gallery`、`modules/search`、`modules/site`。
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
   - 首版采用 GitHub 单管理员登录（Better Auth + PostgreSQL 会话，按 `ADMIN_GITHUB_ID` 授权），不开放公众注册、密码或 Passkey；表结构与迁移统一由 Drizzle PostgreSQL schema（`modules/*/server/schema.ts` + `./drizzle`）管理。
   - **单一事实源 + 两类部署形态**：
     - 由 `lib/server/platform.ts` 统一区分 `self-hosted`（有持久本地盘）与 `serverless`（无持久本地盘）并隔离具体平台环境变量。
     - `self-hosted` 支持零配置本地 `.data/`（嵌入式 PGlite、媒体存储、会话密钥）与外接 PostgreSQL / S3；`serverless` 必须配置 `DATABASE_URL`（未配置时首页与各公开入口展示明确的待配置提示，不伪造静态内容），媒体上传需配置 `S3_BUCKET`（R2 / S3 / MinIO）。
   - **`content/` 可观察数据结构与一次性 Seed**：`content/site.json`（`nimora-site/v1`）、`content/blog/*.md`（`nimora-post/v1`）与 `content/gallery/`（`nimora-gallery/v1`）在全新空库首次初始化时一次性写入数据库（由 `site_settings.bootstrap_seed` 标记防复活），日常作为人类可读样本与导入导出格式。

5. **当前阶段开发原则**
   - 当前仍处于自用与架构演进期（`0.1.0`），优先保持代码与数据库基线简洁干净，不提前背负冗余的外部兼容双轨。
   - 涉及数据库结构变动与迁移时先明确方案再执行；每类改动独立通过 `lint`、`check-types`、单元测试与 Playwright 端到端测试。

---

## 二、已完成阶段

- [x] **P0：收口与模块化重构**：文章 UUID 契约、Server Action 统一包装、ESLint 模块依赖边界与语义颜色约束。
- [x] **P1：媒体能力、Gallery 与首页策展**：`/admin/media` 引用保护、WebP 转码与本地/S3 双后端；`/gallery` 灯箱与 `/admin/home` 策展。
- [x] **P2：跨内容站内搜索**：`modules/search/` 全站检索（`Ctrl/Cmd+K` 与 `/search`）。
- [x] **P3：独立建仓与纯数据库驱动底座**：脱离上游 fork 独立建仓 `IsQuyet/nimora`；落地平台兼容层 `lib/server/platform.ts`、`site_settings` / `site_entries` 入库与 `/admin/site`、动态 `generateMetadata()`、以及 `content/` 目录自动发现与一次性 Bootstrap Seed。

---

## 三、下一阶段开发路线（AI-Native 演进与线上闭环）

### Phase 1：本地完整测试收口
- [ ] 完成全量 Vitest 与 Playwright `npm run test:e2e`（含 `/admin/site` 端到端闭环）回归验证。
- [ ] 本地启动 `npm run dev` 完成站点资料、Markdown 示例渲染与画廊灯箱的直观体验确认。

### Phase 2：AI-Native / Agent 基础能力（`modules/agent`）
- [ ] **最小 Agent Runtime 与受限工具层**：复用现有 `posts`、`gallery`、`search`、`site` 服务定义强类型 Zod 工具，自行实现可控的多轮 Tool Calling Loop（步数上限、超时、错误反馈与轨迹记录）。
- [ ] **作者创作工作台 Agent（`/admin` 内部优先）**：仅管理员登录后可用，支持检索旧文关联、对比观点、匹配画廊/媒体库 `/media/<id>` 配图及协助起草/修改草稿（依托 `post_revisions` 草稿隔离保障安全）。
- [ ] **站内原生 UI 交互与受限访客探索**：在补充足够真实内容及严格请求限流/预算控制后，评估向公开访客开放纯只读探索与站内导航联动。

### Phase 3：线上真实环境闭环验收
- [ ] 在 GitHub 授权 Vercel App 访问 `IsQuyet/nimora` 并完成仓库绑定与代码推送，在空白 Neon 库自动触发首次建表与 Seed。
- [ ] 配置生产 GitHub OAuth、轮换测试 R2 密钥，并在真实域名与真机环境下验收登录、媒体上传及中文输入法（IME）编辑器交互。
