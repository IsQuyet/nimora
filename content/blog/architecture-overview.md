---
id: ea2e3da2-a741-4ba1-9898-79b1c7423f19
title: Nimora 架构导览
description: 从模块分层、人类与智能体零信任隔离、静态加密与密钥轮换，到不可变内容修订和全自动 CI 架构守门，一文看懂 Nimora 的工程设计。
format: nimora-post/v1
---

如果你刚把 Nimora 部署起来（见 [Nimora 部署教程](/blog/9a4f6cd8-744f-4c2b-b45c-b9594b2be761)），或者正在阅读仓库源码，这篇导览会帮你快速建立全局心智模型：它为什么这样分层、怎么防止代码越写越乱，以及如何把 AI 助手安全地接入个人站点。读完后可以在 `/admin/posts` 自由编辑或删除本文。

> [!NOTE]
> 本文描述的是 Nimora 当前的稳定架构基线。文章中的依赖方向、零信任隔离与加密表登记都不是“口头约定”，而是直接写进了 ESLint 与自动化测试里的硬性门禁。

## 设计出发点

个人站点类项目最容易在演进中陷入两种失衡：一种是把所有逻辑揉进路由文件，最后牵一发动全身；另一种则是为了“统一管理”造出一个无所不包的顶层上帝模块，每加一个配置项都要横跨半个仓库改代码。

Nimora 的架构只围绕三条原则展开：

1. **单向清晰的领域分层**：让每个目录的名字就是它的职责边界，绝不为了图省事把功能“寄养”在别家模块里。
2. **人类控制面与智能体运行面物理隔离**：凡是只能由人类站长管理的密钥、风控与预算护栏，智能体在代码依赖层面就完全碰不到。
3. **规则交给工具执行**：把分层、零信任、类型安全查询与密钥轮换登记全部固化进静态检查和 CI 测试，让后续迭代越做越省心。

## 整体拓扑：8 层 15 模块与 `app/` 组合根

全仓遵循严格的单向依赖方向：**`lib/`、`components/`、`hooks/` → `modules/`（按 8 个层级逐层向上）→ `app/`**。下层不可引用上层，同层模块彼此禁止互引。

```mermaid
flowchart TB
  L0["Layer 0：lib / components / hooks（纯无状态原语，零业务与零 DB）"]
  T1["Tier 1：auth（会话·主密钥·用户权限表） ｜ markdown（编辑与渲染）"]
  T2["Tier 2：preferences（全站偏好与强类型语言解析）"]
  T3["Tier 3：media（图片处理·存储引擎·S3/R2 凭据）"]
  T4["Tier 4：posts（文章与修订） ｜ gallery（画廊作品）"]
  T5["Tier 5：search ｜ comments（评论与 Webhook） ｜ media-library（跨内容媒体审计）"]
  T6["Tier 6：site（站点资料·首页策展·公开导航）"]
  T7A["Tier 7a：agent（纯对话运行内核与流量事实）"]
  T7B["Tier 7b：llm（模型协议·供应商加密凭据·可用模型）"]
  T8["Tier 8：system（底座·热轮换·Seed·概览） ｜ access（已登录账号权限） ｜ agent-policy（公开熔断·写作记忆）"]
  APP["app/：Next.js 路由入口与唯一页面组合根"]

  L0 --> T1 --> T2 --> T3 --> T4 --> T5 --> T6
  T6 --> T7A
  T6 --> T7B
  T7A --> T8
  T7B --> T8
  T8 --> APP
```

这套分层里有三个刻意为之的设计取舍：

- **`app/` 是唯一的页面组合根**：比如 `/admin/settings/system` 页面需要同时展示运行环境与主密钥轮换、媒体存储配置、AI 供应商接入和评论 Webhook。我们没有把这 4 块代码塞进 `modules/system/`，而是让 `llm`、`media`、`comments` 各自自治持有自己的数据表、凭据逻辑、Server Action 和管理表单，再由受保护的 `app/admin/(protected)/settings/system/page.tsx` 并排拼装。以后新增第 4 类外部集成（如邮件通知）时，只需新增独立域并挂载到组合根，对 `system` 零侵入。
- **全仓零裸 SQL 绕层**：请求级语言解析（`getRequestLocale`）需要读取数据库里的默认站点语言，因此我们将 `site_preferences` 与服务端语言解析整体收口到 **Tier 2 `preferences`**，用 Drizzle 强类型查询替代绕层 SQL，`lib/i18n/` 回归纯粹的词典与无状态函数。
- **公开站点模块保持纯粹**：跨文章和画廊的媒体引用审计独立为 **Tier 5 `media-library`**，全库冷启动初始化（`bootstrap-seed`）与仪表盘概览归入 **Tier 8 `system`**，让 **Tier 6 `site`** 彻底摆脱对底层存储与后台聚合的耦合。

## 安全核心：人类控制面与智能体零信任隔离

个人站点接入 AI 助手后，最敏感的问题不是“模型能不能回答好”，而是**如何确保智能体绝不可能越权读取外部凭据、篡改自己的预算护栏，或绕过人工确认修改内容**。

Nimora 在依赖图和运行时两个层面做了物理隔离：

| 隔离维度 | 实现方式 | 达成效果 |
| --- | --- | --- |
| **模型凭据隔离** | **Tier 7 `agent` 与 `llm` 同层互不可见** | `modules/agent/` 无法导入供应商表、API Key 解密或模型管理代码；运行时由 `app/api/**` 从 `llm` 解析出脱敏 `LanguageModel` 实例再注入给 `agent`。 |
| **主密钥隔离** | `auth` 拆分为 `master-secret.ts` 与 `secret-crypto.ts` | 主密钥原文仅限 `auth`、`system` 与启动脚本访问；`agent` 写草稿所需的工具审批签名密钥，由上层路由通过 `deriveScopedSigningKey()` 单向派生后注入，智能体全程碰不到 `AUTH_SECRET`。 |
| **人类治理隔离** | **Tier 8 正交拆分为 `system` / `access` / `agent-policy`** | `agent` 只保留对话内核与流量计数事实表；公开对话总开关、日请求/Token 熔断阈值、作者写作记忆全归 `agent-policy`，已登录账号限制全归 `access`，`agent` 内零后台管理写 Action、零 `process.env` 读取。 |
| **写操作隔离** | 管理员写作工具走 HMAC 人工审批 + 乐观锁 | 写作助手只能保存草稿或局部增量改稿（`save_post_draft` / `patch_post_draft`），绝无公开发布权限；每次写草稿前暂停等待作者在界面确认，并校验 `revisionId` 与编辑器内容基线指纹防止并发覆盖。 |
| **访客防刷保护** | 公开助手只读工具 + 全站预算熔断断路器 | 公开访客助手仅暴露已发布文章、已发布画廊、站内搜索与公开站点资料工具；每一步推理实时增量累加全站 Token 消耗，触顶瞬间自动跳闸停服并中止当前多步执行（网络层 IP 限流交由反代或平台防火墙处理，不在应用层堆砌 IP 黑名单）。 |

> [!TIP]
> 在评论审核页 `/admin/comments` 里，管理员可以一键封禁评论作者，而封禁逻辑属于顶层 Tier 8 `access`。为了让 Tier 5 `comments` 不反向依赖上层、也不必在 `auth` 留破例，我们利用 Next.js App Router 支持将 Server Action 作为 prop 传递的特性，直接由 `app/admin/(protected)/comments/page.tsx` 组合根注入封禁回调，实现全仓零破例。

## 极简启动与静态加密存储

Nimora 尽量压缩了部署期必须手动维护的环境变量——启动站点只需要数据库（自托管留空 `DATABASE_URL` 时自动使用本地嵌入式 PGlite，无需额外安装数据库服务）与登录/加密锚点（`AUTH_SECRET`、GitHub OAuth 与 `ADMIN_GITHUB_ID`）。

其余所有外部基础设施凭据——AI 供应商 API Key、S3 / Cloudflare R2 对象存储 Secret Access Key、新评论通知 Webhook URL——均在后台图形界面配置，并遵循同一套安全规范：

- **静态加密**：通过 `AUTH_SECRET` 经 HKDF 派生独立上下文密钥，采用 **AES-256-GCM（`v2:<kid>:<iv>:<tag>:<ciphertext>` + 记录级 AAD）** 密文落库，防止密文跨行移植，永不下发客户端明文。
- **声明式全库重加密与热轮换**：所有加密列集中登记在 `modules/system/server/reencrypt.ts` 的声明式注册表 `SECRET_REENCRYPTION_REGISTRY` 中。自托管文件模式下可在 `/admin/settings/system` 一键在数据库事务内原子重加密全库凭据并热替换密钥文件；环境变量模式下只需短暂配置 `AUTH_SECRET_PREVIOUS`，构建或启动阶段的 `setup.ts` 会自动完成升级。
- **受控出站探活**：供应商 `/models` 拉取、S3/R2 连通性验证与 Webhook 测试均经统一出站 URL 守卫校验，阻断内网地址探测与重定向跳转。

## 不可变内容历史与默认拒绝访问

博客内容与图片资产采用面向长期归档的数据模型：

- **UUID 身份、不可变历史与站内关联**：每篇文章拥有稳定的 UUID 身份（`nimora-post/v1`），搭配站内所见即所得写作与渲染体验（见 [可视化编辑器使用指南](/blog/c4f82e9b-6d17-4a53-8e21-9b3c4d5e6f70) 与 [Markdown 语法示范](/blog/8b9e6c1a-4c3b-4e92-9f41-2d8a7f5e3c10)），正文编辑始终写入可回滚修订 `post_revisions`，当前草稿与公开发布指针分别指向独立修订快照；同时通过 PostgreSQL 触发器在数据库层禁止 `UPDATE` 已落盘的历史修订、发布记录与幂等写回执，从根源上保证版本链不可篡改。每次发布时服务端通过 Markdown AST 自动登记媒体引用与站内 `/blog/<uuid>` 链接，让阅读页底部的双向「站内关联」随写作自然生长，无需在正文手写维护延伸阅读。
- **未公开内容默认拒绝**：未发布草稿与仅在草稿中引用的图片严格限定管理员可读；访问 `/media/[id]` 时，服务端实时校验图片是否已被任意已发布文章或已发布画廊引用，未公开图片对匿名访客统一返回 `404`。
- **双层后台鉴权**：所有后台受保护页面统一归入路由组 `app/admin/(protected)/`（由布局无条件校验管理员会话）；管理端 API 在外层 `proxy.ts` 实施无会话即刻 `401` 拦截，内层再由 `withAdmin` 与 `runAdminAction` 完成纵深鉴权与安全错误收口，绝不向前端泄漏原始校验堆栈或数据库异常。

## 把架构规范写进 CI，而不是靠自觉

文档很容易过时，所以 Nimora 把几乎所有架构约束都翻译成了会在本地与 CI 中自动报错的静态和动态守门：

1. **ESLint 互斥边界门禁（`eslint.config.mjs`）**：自动校验 8 层 15 模块方向与同层禁引、前后端 `server/` 隔离、`master-secret` / `credentials-*.ts` / 高敏 `ui/admin-*.tsx` 访问白名单、`agent` 禁止 `process.env`、全仓非测试禁止裸 `database.execute()`，以及禁止色板硬编码（强制走语义颜色变量）。
2. **架构一致性测试（`test/architecture-guards.test.ts`）**：自动反射扫描全仓 Drizzle Schema 中所有含 `encrypted` / `secret` 的列，强制 100% 登记在重加密注册表中（新增第 4 张加密表若漏注册，单测直接失败）；同时校验 `modules/agent/**` 零信任、统一缓存失效收口、高敏写 Action 统一走 `runAdminAction`，以及 `scripts/*.ts` CLI 依赖树零 `server-only` 巡检。
3. **后台越权自动化压测矩阵（`test/admin-auth-matrix.test.ts`）**：自动枚举全仓管理端 API 路由与 `"use server"` 导出函数，验证匿名访客与普通登录成员一律被拦截且零数据库触达。

完整的工程协作规范、设计哲学与演进路线图位于仓库内的 `AGENTS.md` 与 `docs/` 目录。
