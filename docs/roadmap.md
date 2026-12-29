# Nimora 开发路线与架构约定

> 本文件同步了本项目的核心架构决策、产品语义与后续演进路线，作为仓库内的轻量参考，避免切换工具或新开会话后上下文丢失。

## 一、核心架构与产品约定

1. **模块划分与依赖方向**（由 `eslint.config.mjs` 的 `moduleTiers` 强制检查）
   - 顶层按 8 层 15 模块划分：`auth` / `markdown` → `preferences` → `media` → `posts` / `gallery` → `search` / `comments` / `media-library` → `site` → `agent` / `llm`（双轨同层物理隔离）→ `system` / `access` / `agent-policy`（纯人类站长顶层控制面）。
   - `lib/` 与 `components/` 不认识具体业务；模块内 `server/` 仅在服务端运行，浏览器端只能通过 `server/actions/` 调用；同层模块互不引用。
   - 新增内容栏目或 Agent 能力时按 `modules/<能力>/` 建模块并登记到 `eslint.config.mjs` 分层中，跨内容能力放在内容模块之上的一层。

2. **设计语言与布局规范**
   - 公开页与管理后台属于同一网站，共享视觉体系与组件（shadcn + Motion），不另起一套后台风格。
   - 全站采用“铺满视口的页头/页脚 + 最宽 1200px 的 12 列画布 + 页面声明版式（概览 / 阅读 / 列表-详情 / 工作区 / 聚焦）”。
   - 断点按窗口尺寸等级设定（`sm` 600 / `md` 840 / `lg` 1200 / `xl` 1600）；颜色统一使用 `app/globals.css` 中的语义变量，由 ESLint 禁止在界面代码里直接写色板字面色。
   - 导航遵循唯一性规则：同一栏目任一时刻只在一处显示（桌面页头放精选栏目，其余与手机端全部栏目进左侧抽屉）。

3. **写作、版本与媒体边界**
   - 文章 ID 统一使用系统生成的 UUID，修改标题不改变文章地址；文件协议 `nimora-post/v2` 采用原生 Markdown 优先（H1 与 `title` 双向补全、5 项作者元数据，移除独立 `description` 与双轨发布时间），带已有 `id` 导入须经确认替换。
   - 浏览器本地草稿箱（IndexedDB `nim-local-drafts`）全局最多保留 5 份独立完整文章，由作者显式保存与 Push（新建公开/私有或替换任意服务器文章），不自动留稿；服务端取消独立草稿表，统一为 `posts`（`visibility: 'public' | 'private'`）+ 每篇最多 3 份 `post_versions`（UUID 短 ID、截断式回退）。
   - 仅当前公开版本引用的图片允许匿名读取，任意保留版本引用的图片均受删除保护（`post_version_media`），站内关联索引由 `post_links` 维护。

4. **认证、存储与平台兼容层**
   - 首版采用 GitHub 单管理员登录（Better Auth + PostgreSQL 会话，按 `ADMIN_GITHUB_ID` 授权），后续扩展普通登录用户用于分配受控免费额度；表结构与迁移统一由 Drizzle PostgreSQL schema（`modules/*/server/schema.ts` + `./drizzle`）管理。
   - **最小启动环境变量原则（只需数据库与登录/加密锚点）**：
     - 由 `lib/server/platform.ts` 统一区分 `self-hosted`（有持久本地盘）与 `serverless`（无持久本地盘）并隔离具体平台环境变量。
     - 启动阶段真正强依赖的外部配置收敛为**数据库与身份/加密锚点**：`self-hosted` 支持零配置本地 `.data/`（嵌入式 PGlite、媒体存储、会话密钥）；`serverless` 只需配置 `DATABASE_URL`、登录鉴权与根密钥 `AUTH_SECRET`（未配置数据库时首页与各公开入口展示明确的待配置提示，不伪造静态内容）。
     - **外接第三方服务配置入库计划**：R2/S3 对象存储连接参数（媒体文件本身仍存 R2/S3 或本地盘，入库的是连接配置）与 AI 供应商配置均不再长期依赖大量环境变量，统一由服务端加密入库并通过管理后台图形化配置、热生效。
   - **`content/` 可观察数据结构与一次性 Seed**：`content/site.json`（`nimora-site/v1`）、`content/blog/*.md`（`nimora-post/v2`）与 `content/gallery/`（`nimora-gallery/v1`）在全新空库首次初始化时一次性写入数据库（由 `site_settings.bootstrap_seed` 标记防复活），日常作为人类可读样本与导入导出格式。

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
- [x] 完成全量 Vitest 与 Playwright `npm run test:e2e` 回归验证。
- [ ] 本地启动 `npm run dev` 完成站点资料、Markdown 示例渲染与画廊灯箱的直观体验确认。

### Phase 2：第三方集成配置入库、架构收口与 P0 安全闭环
- [x] **服务端统一密钥加密与轮换闭环**：基于 `AUTH_SECRET`（`getAuthSecret()`）派生 AES-256-GCM `v2 + AAD` 加密能力，第三方 Secret（R2/S3 `secretAccessKey`、AI `apiKey`、新评论 Webhook URL）统一加密落库；环境变量模式通过 `AUTH_SECRET_PREVIOUS` 在 `setup.ts` 启动/部署阶段自动迁移，自托管留空文件模式可在 `/admin/settings/system` 原地热轮换并刷新认证实例。
- [x] **物理默认拒绝（Default-Deny）与全仓越权压测矩阵**：将受保护管理页全部收拢至 `app/admin/(protected)/`（布局无条件 `requireAdminSession()`），登录页独立于顶级 `/login` 路由；新增 Next.js 16 `proxy.ts` 守卫 `/api/admin/*` 与文章导出路由，并新增自动枚举全仓管理端 API 与 Server Action 的 `test/admin-auth-matrix.test.ts`。
- [x] **`/admin` 后台信息架构重整（仪表盘 + 独立文章入口 + 合并媒体画廊 + 统一设置中心，4 个一级入口）**：
  - **`Overview`（`/admin`）**：后台仪表盘总览——聚合文章/草稿/媒体与画廊统计、数据库/R2 存储/AI 供应商就绪状态与近期运行摘要。
  - **`Posts`（`/admin/posts`，含 `/admin/posts/*` 与独立导入入口 `/admin/import`）**：独立文章管理列表、草稿、带锚点保留裁剪的修订历史与导入导出。
  - **`Media`（`/admin/media`）**：合并原 Media 与 Gallery 后台管理，支持 S3/R2 浏览器去 EXIF WebP 预签名直传（无感回退服务端通道）与 `npm run media:migrate-s3` 本地迁移脚本。
  - **`Settings`（`/admin/settings/*`）与站内指引（`/admin/guide`）**：按域名与安全隔离边界拆分为五栏配置中心——`site`（站点资料与首页策展）、`preferences`（独立 `site_preferences` 全站非涉密偏好）、`agent`（模型启用/公开策略、作者写作规范与公开断路器）、`access`（已登录账号权限限制）、`system`（运行环境、主密钥热轮换、媒体存储、AI 供应商接入与单模型探活、评论 Webhook，全面收口高噪音表单至弹窗编辑），并配套 `/admin/guide` 配置检查清单与初始化辅助工具。
- [x] **取消重复聊天页，全站对话收口到侧边抽屉**：移除 `/admin/agent` 聊天室页面（仅保留侧边抽屉作为全站对话入口）。
- [x] **公开 AI 零门禁断路器与每步增量记账**：
  - [x] 取消 90s 单并发短锁与机械冷却；`publicChatEnabled` 默认关闭（公开模型池为空时禁止开启），开启后对访客免登录开放只读问答。
  - [x] 管理端与公开端均配置 `maxDuration = 300`（Vercel Fluid Compute）与 `onStepEnd` 每步实时增量落库；当日全站总请求或总 Token 触达安全阈值时自动跳闸关停并记录原因（网络层 IP 限流/封禁交由反代或平台防火墙处理，不在应用层堆砌 IP 黑名单）。
  - [x] 延续站内工具物理只读隔离与 `save_post_draft` 基于 `post_revisions` 的 HMAC 人工审批边界。
- [x] **原生纯文本评论与可选加密 Webhook 异步通知（`modules/comments` + `/admin/comments`）**：
  - [x] 三层身份（访客 / GitHub 普通登录用户 / 管理员），支持扁平两级讨论与 `@被回复人` 语义标记（`replyToUserId`），纯文本无附件，默认 `pending` 仅本人与管理员即时可见、管理员精选后公开，支持可选加密 Webhook 异步通知与用户封禁控制。
- [x] **纯 Tiptap 3 编辑器、Mermaid 静态预渲染与 AST 语义块级 Diff**：
  - [x] 彻底移除 CodeMirror 6 与 Source 视图切换，以纯 Tiptap 3（ProseMirror）作为唯一编辑器内核，支持代码围栏元数据保留、转义 `\$` 行内公式、非法相对图片显式告警、Markdown 粘贴自动富文本与一键复制 Markdown。
  - [x] 保存/发布时浏览器端预渲染并严格消毒亮暗双主题 Mermaid SVG 存入独立 `post_mermaid_svgs` 表，公开阅读页实现 0KB Mermaid 运行时与 0 布局抖动。
  - [x] 统一 `remark-parse + remark-gfm + remark-math` AST 语义规范化与顶级块级 Diff（覆盖编辑器 Diff Gutter、历史对照与 Agent 审批预览），修复搜索 SQL 相关性召回截断并补齐 Chromium CDP 中文 IME 回归测试。
- [x] **极简版 Agent 上下文工程、局部补丁与轻记忆增强**：
  - [x] `read_published_post` / `read_post_draft` 支持超 8,000 字时返回完整标题大纲（TOC + `charOffset`）与 `offset`/`limit` 分段续读；动态 `<live_editor_draft>` 移至 `prepareStep` 尾部注入以保护 System Prompt 前缀 Prompt Caching 命中率且不污染持久化消息。
  - [x] 新增 `patch_post_draft` 局部精确补丁工具（`edits: Array<{ target, replacement }>` 原子防呆、同 `revisionId` 下对齐未保存 `liveDraft` 基线、HMAC 人工审批与 AST 语义块级 Diff 预览）。
  - [x] 复用 `agent_quota_settings` 单例表增加管理员专属「作者写作规范 / 长期记忆」（`/admin/settings/agent`，4,000 字上限，仅注入管理员 System Prompt 静态前缀，与公开访客物理隔离）。
  - [x] 支持 Tiptap 选区悬浮工具栏「问 AI」划选直问联动侧边抽屉、`AgentMarkdownLink` 站内 `[文章标题](/blog/<uuid>)` 平滑跳转与 10 项 Vitest Agent 行为回归评测（`modules/agent/server/evals.test.ts`）。
- [x] **文章双向站内关联与相邻翻页导航**：
  - [x] 新增 `post_publication_links` 轻量发布链接索引表（不设目标外键、查询 `INNER JOIN post_published` 严格隔离草稿与已撤稿文章）及基于 `remark-rehype` AST 的站内 `/blog/<uuid>` 链接提取。
  - [x] 文章阅读页底部纯服务端渲染双区块（零公开页客户端 JS、就地编辑态自动隐藏）：「站内关联」（合并去重呈现「相互提及 / 文中提及 / 提及本文」三态，无关联自动隐藏）与对齐博客列表排序的「较新一篇 / 较早一篇」翻页导航。

### Phase 3：线上真实环境闭环验收
- [x] 已绑定 Vercel 与 `IsQuyet/nimora`（生产分支 `main`），并完成多轮生产部署（均 Ready）。
- [x] 在空白 Neon 库（`nimora-db`）完成首次建表与 Bootstrap Seed 自动触发验证（写入示例文章 2 篇，未配存储时画廊跳过）。
- [ ] 仅配置最小启动环境变量（`DATABASE_URL`、GitHub OAuth、`AUTH_SECRET`、`ADMIN_GITHUB_ID`——已完成并验证 `/login` 切换），随后在 `/admin/settings` 图形界面完成 R2 存储与 AI 供应商配置及连通测试。
- [ ] 在真实域名与真机环境下验收登录、媒体上传、侧边抽屉 Agent 对话及中文输入法（IME）编辑器交互。

### Phase 4：内容网络与长期可选演进（按需触发）
- [ ] **独立文章关系图谱视图（`/blog/graph`）**：
  - [ ] 直接复用 `post_publication_links` 与 `post_published` 公开索引构建有向引用图谱，零额外内容维护字段、严格隔离草稿。
  - [ ] 定位为 `/blog` 列表页顶部的克制视图切换入口（列表 / 关系图谱），不占用一级顶栏导航，保持文章阅读页 0KB 图谱运行时。
  - [ ] 纸墨极简风格渲染（全部读取全站语义颜色变量，自动适配明暗主题与自定义强调色；减弱动效下直接收敛静态布局），支持悬停高亮一跳关联、节点摘要预览卡片与“隐藏孤立文章”开关。
- [ ] **站内混合语义检索（PostgreSQL `pgvector`）**：文章积累至 50–100 篇以上且关键词召回不足时再引入，以独立切片向量表挂载至 `search_site` 内部（不破坏本地 PGlite 零配置启动，仅作为可选扩展增强）。
- [ ] **对话式写作记忆更新（`save_writing_memory`）**：高频通过对话微调写作规范时按需补充，复用既有人工确认卡片防误写。
- [ ] **站内内容质检工具**：基于已入库的 `post_publication_links` 与 `post_publication_media`，按需提供全站断链与失效图片一键巡检。

---

## 四、明确不做清单（长期防过度设计红线）

以下方向经评估与个人独立站定位或既有架构原则冲突，后续迭代默认不引入：

1. **不做光标前后动态滑窗切片**：复杂度高、破坏 System Prompt 前缀 Prompt Caching，不适合博客写作流。
2. **不做 Multi-Agent 群聊 / 多智能体接力**：单 Agent + 精简工具集延迟最低、行为最可控。
3. **不做外部独立向量数据库**：坚持单 PostgreSQL / 本地 PGlite 架构底座。
4. **禁止公开访客端写入任何长期记忆**：公开端严格只读检索，防止知识库污染。
5. **不在应用层堆砌 IP 审计、IP 黑名单与反代请求头配置**：应用层只守全站预算断路器与登录账号封禁；网络层封 IP 交给反代、CDN 或平台防火墙处理。
6. **不推翻 `/blog/<uuid>` 改多语言语义 Slug**：坚持不可变 UUID 身份以保障站内双向引用与未来关系图谱长期零断链。
