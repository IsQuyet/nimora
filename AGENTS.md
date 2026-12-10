<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

---

# Nimora 工程协作与架构规范

> 本文件面向在本仓库协作的开发者与 AI Coding Agent，约定稳定不变的代码边界、UI 存放策略与验证方式。
> 产品设计哲学与体验准则见 [`docs/design-philosophy.md`](./docs/design-philosophy.md)，阶段规划与功能演进路线见 [`docs/roadmap.md`](./docs/roadmap.md)，三者职责分离、互不替代。

## 1. 模块分层与依赖边界（由 `eslint.config.mjs` 强校验）

- 顶层依赖方向：**`lib/`、`components/`、`hooks/` → `modules/`（按 `moduleTiers` 逐层向上）→ `app/`**。
- 当前模块层级（`eslint.config.mjs`）：`[['auth', 'markdown'], ['preferences'], ['media'], ['posts', 'gallery'], ['search', 'comments', 'media-library'], ['site'], ['agent', 'llm'], ['system', 'access', 'agent-policy']]`：
  - Tier 7 采用双轨同层物理隔离：`agent`（纯运行内核与流量事实）与 `llm`（模型协议、加密供应商凭据与模型配置）同层互不可见，通过 `app/` 组合根注入 `LanguageModel`、默认模型及派生签名密钥；
  - Tier 8 按正交职责平级拆分为 3 个仅服务人类站长后台的顶层模块：`system`（环境、主密钥热轮换、声明式全库重加密注册表、冷启动 Seed 与后台概览）、`access`（账号封禁与 IP 黑名单）、`agent-policy`（公开断路器策略与作者写作记忆）；
  - `llm` / `media` / `comments` 各自自治持有 `credentials-*.ts`、配置 Action 与 `ui/admin-*.tsx`，由 `app/admin/(protected)/settings/*` 作为页面组合根拼装，并由 ESLint 物理拦截 `agent` 与公开路由接触任何凭据、主密钥及高敏 UI。
  - 新增 `modules/<能力>/` 时必须同步登记到 `eslint.config.mjs` 的 `moduleTiers`。
  - 同层模块禁止互引；下层禁止引用上层；跨模块和跨顶层目录统一使用 `@/` 路径导入。
- **前后端隔离**：`modules/*/server/` 仅允许服务端调用；客户端组件只能通过 `server/actions/` 或 `app/api/` 路由与服务端通信（ESLint `serverOnly` 规则强拦截）。
- **国际化与跨模块通信**：多语言词典与无状态解析函数统一放在 `lib/i18n/`，服务端强类型请求语言解析（查 `site_preferences`）统一放在 Tier 2 `modules/preferences/server/locale.ts`（全仓非测试禁止裸 `database.execute()`，ESLint 禁止在 UI 组件里用 `locale === 'zh'/'en'` 绕过词典）；跨模块浏览器事件收口于 `lib/writing-context-bridge.ts`（禁止裸写 `new CustomEvent('nimora:...')`）；前端主题/强调色/减弱动效存储键统一由 `lib/theme-storage.ts`、`lib/theme-accent.ts`、`lib/motion-preference.ts` 维护。
- **对称反馈、缓存失效与架构守门**：服务端后台 Action 统一走 `runAdminAction` 并使用 `.safeParse()` + `UserFacingError`（`lib/server/user-facing-error.ts`）保证不泄漏原始 `ZodError` JSON 或数据库异常；跨路由缓存失效统一收口在 `lib/server/revalidate.ts`；客户端写操作反馈与未保存离开保护分别收口于 `hooks/useActionFeedback.ts`（同步内联状态栏与 Sonner 原生叠卡通知）与 `hooks/useBeforeUnload.ts`，并由 `eslint.config.mjs` 与 `test/architecture-guards.test.ts` 全仓自动守门。

## 2. UI 组件存放与视觉规范

任何新写或重构 UI 组件，按下面四层判定树就位，不混放：

1. **`app/`（仅路由入口）**：只放 Next.js 路由约定文件（`page.tsx`、`layout.tsx`、`route.ts` 等及其测试），不存放可复用 UI 组件。
2. **`modules/<能力>/ui/`（业务组件）**：凡是认识业务数据模型、Server Action、领域文案或特定功能状态的组件（文章、草稿、媒体库、画廊、搜索、站点配置、Agent 对话等），一律放进所属模块的 `ui/` 目录。
3. **`components/layout/`（全站版式骨架）**：仅放与业务无关的全站布局容器与导航骨架（如 `Canvas`、`PageHeader`、`Panes`、`SettingsNav`）。
4. **`components/` 原语目录（严禁出现任何业务逻辑与 `@/modules/*` 引用）**：
   - `components/ui/`：严格保留给 `npx shadcn` 官方 CLI 管理的组件（对齐 `components.json`）；修改站点样式（如胶囊圆角、语义变量）后应记录在 `components/BASELINE.md` 以便后续 diff 升级。
   - `components/ai-elements/`：保留给 Vercel `AI Elements` CLI 引入的对话界面原语。
   - `components/motion/`：存放基于 `motion` 的动效与视觉增强原语，不混入 `components/ui/`。
   - `components/primitives/`：仅放极少数不来自外部 CLI、又确需跨模块复用的纯自写无业务基础控件（如基础表单包装）。

**视觉与样式铁律**：
- 公开站与管理后台共享同一套 shadcn + Motion 设计体系；全站对齐 1200px 12 列画布与 `app/globals.css` 语义变量。
- **严禁直接写 Tailwind 色板字面色**（如 `bg-zinc-*`、`text-white`，由 ESLint `semanticColors` 自动拦截），统一使用 `bg-background`、`text-muted-foreground`、`bg-code` 等语义角色。
- 所有路由常量统一收口在 `lib/routes.ts`（开启 `typedRoutes` 校验），导航遵循“同一栏目任一时刻只在一处显示”；ESLint 禁止业务代码中直接写原生 `<select>` 或 `window.confirm/alert/prompt`，统一使用 shadcn `Select`、`AlertDialog` 与 Sonner。

## 3. 数据、安全与 AI 配置边界

- **数据库与迁移**：统一使用 Drizzle PostgreSQL Schema（`modules/*/server/schema.ts`）与 `./drizzle` 迁移；本地 `self-hosted` 留空 `DATABASE_URL` 时走嵌入式 PGlite，托管平台（`serverless`）约束由 `lib/server/platform.ts` 统一隔离。
- **内容与媒体隔离**：文章使用 UUID 身份（`nimora-post/v1`）；未发布草稿与未公开关联图片严格限制仅管理员可读；跨平台数据目录与密钥读取只走服务端工具；高频保存自动按锚点保留策略裁剪超额非锚点 `post_revisions`（始终保留当前草稿、全部历史发布与 `restored_from_revision_id` 溯源链）。
- **物理默认拒绝与最小启动环境变量**：所有受保护后台页面归入 `app/admin/(protected)/`（由布局无条件调用 `requireAdminSession()`），`/api/admin/*` 与文章导出路由外层由 `proxy.ts` 实施无会话 Cookie 即刻 401 拦截，内层由 `withAdmin` / `getAdminSession` 纵深核验并受 `test/admin-auth-matrix.test.ts` 全仓自动化越权矩阵回归覆盖。启动只需数据库（`self-hosted` 留空 `DATABASE_URL` 走嵌入式 PGlite）与登录/加密锚点（`AUTH_SECRET`、`GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`ADMIN_GITHUB_ID`）。R2/S3 存储连接参数、AI 供应商/模型策略配置与可选新评论 Webhook URL 均通过 `AUTH_SECRET` 派生 AES-256-GCM（`v2 + AAD`）密文存入数据库并在 `/admin/settings/*` 图形界面管理（绝不下发客户端或明文落库）；环境变量模式通过 `AUTH_SECRET_PREVIOUS` 在 `setup.ts` 启动/构建阶段自动重加密，自托管文件模式可在 `/admin/settings/system` 原地热轮换。
- **绝对不向仓库或日志提交或打印 `.env.local` 中的真实密钥**。

## 4. 验证与命令约定

- 代码或配置改动完成后按需验证以下检查：
  - `npm run check-types`（`next typegen && tsc --noEmit`）
  - `npm run lint`（含模块层级、跨界导入与语义颜色规则检查）
  - `npm test`（Vitest 单元测试，局部改动可先跑对应目录单测）
  - `npm run build`（自建生产构建需设置 `SITE_URL`，如 `SITE_URL=http://127.0.0.1:3000`）
  - `npm run test:e2e`（Playwright 端到端回归）
- 在 Windows PowerShell 环境执行复合命令时使用 `;` 配合 `$LASTEXITCODE` 检查，不使用 `&&`。

## 5. Git 提交规范

- 提交信息遵循 **Conventional Commits v1.0.0**（`<type>[optional scope][!]: <description>`），由 `.githooks/commit-msg` 在提交时校验通用格式（仓库钩子本身不限制自然语言）。
- 在本仓库协作时，`<description>` 统一使用简洁中文，保持提交历史语言一致，并按模块或关注点拆分提交。
- `.githooks/commit-msg` 在通用格式通过后会检查本机用户目录下的可选扩展脚本（`~/.githooks-local/commit-msg.mjs` 或 `~/.githooks-local/commit-msg`），仅在本地存在时触发个人附加校验。

