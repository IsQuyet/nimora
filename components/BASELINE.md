# `components/` 基线与目录索引

> 本文件记录 `components/` 下外部 CLI 基线组件与站点本地定制点，便于后续执行 `npx shadcn@latest diff` 或引入 `AI Elements` 时快速识别差异。目录放置准则见根目录 [`AGENTS.md`](../AGENTS.md)。

## 目录职责分工

| 目录 | 来源与归属 | 规则约束 |
| --- | --- | --- |
| `components/ui/` | `npx shadcn@latest` 官方 CLI 托管（配置见 [`components.json`](../components.json)，style: `new-york`） | 禁止引入 `motion` 与业务逻辑（ESLint 拦截） |
| `components/ai-elements/` | `npx ai-elements@latest` 官方 CLI 托管 | 严禁直接写色板字面色；不引用 `modules/` |
| `components/motion/` | Motion / Motion-Primitives 动效与视效原语 | 仅做纯视觉与交互增强，不耦合业务模型 |
| `components/primitives/` | 极少数纯自写跨模块基础控件 | 无业务逻辑与领域文案 |
| `components/layout/` | 全站版式骨架（`Canvas`、`PageHeader`、`Panes`、`AdminNav`） | 允许组合基础原语，不直接读取业务存储 |

---

## `components/ui/` 基线记录（shadcn/ui）

| 文件 | 上游基线 | 本地站点定制摘要 |
| --- | --- | --- |
| [`ui/button.tsx`](./ui/button.tsx) | shadcn `button`（`2bdd25c` 引入、`be5194c` 更新） | 改为站点胶囊圆角 `rounded-full`；新增 `quiet` 变体与 `icon-sm` / `text` 尺寸；默认使用语义色角色 |
| [`ui/alert-dialog.tsx`](./ui/alert-dialog.tsx) | shadcn `alert-dialog`（`2bdd25c` 引入、`be5194c` 更新） | 遮罩改用 `bg-overlay`，弹窗改用 `bg-popover` / 语义变量 |
| [`ui/dropdown-menu.tsx`](./ui/dropdown-menu.tsx) | shadcn `dropdown-menu`（`9fcf23c` 引入） | 精简对齐站点主题与管理员菜单所需导出，使用语义色变量 |
| [`ui/sheet.tsx`](./ui/sheet.tsx) | shadcn `sheet`（`9fcf23c` 引入） | 支持 `side: 'left' | 'right' | 'bottom'`，适配桌面、移动端侧边与底部抽屉以及 `bg-popover` / `bg-overlay` |
| [`ui/dialog.tsx`](./ui/dialog.tsx) | shadcn `dialog`（随 `@ai-elements/model-selector` 引入） | 遮罩改用语义变量 `bg-overlay`（替代 `bg-black/50`），`cn` 导入统一收口为 `@/lib/utils` |
| 其余原版 shadcn 原语 | `button-group`、`collapsible`、`command`、`hover-card`、`input`、`input-group`、`select`、`separator`、`spinner`、`textarea`、`tooltip` | 保持上游原版行为；`cn` 导入统一改为 `@/lib/utils` |

---

## `components/ai-elements/` 基线记录（Vercel AI Elements）

通过 `npx shadcn@latest add @ai-elements/<name>` 引入（`components.json` 已登记 `@ai-elements` 注册表）：

| 文件 | 本地兼容适配摘要 |
| --- | --- |
| [`ai-elements/conversation.tsx`](./ai-elements/conversation.tsx) | 保持上游原版（`StickToBottom` 自动滚底 + 回到底部悬浮按钮） |
| [`ai-elements/message.tsx`](./ai-elements/message.tsx) | 保持上游原版（`from` 左右消息分栏与气泡） |
| [`ai-elements/prompt-input.tsx`](./ai-elements/prompt-input.tsx) | 保持上游原版行为（禁拖拽自动增高输入、IME 防误发送、附件/工具栏插槽）；第 865 行改用浅拷贝 `delete` 剥离前端临时 `id` 以消除未用变量警告 |
| [`ai-elements/reasoning.tsx`](./ai-elements/reasoning.tsx) | 保持上游原版（流式自动展开与耗时折叠） |
| [`ai-elements/model-selector.tsx`](./ai-elements/model-selector.tsx) | 保持上游原版（基于 `CommandDialog` 的可搜索模型弹窗） |
| [`ai-elements/shimmer.tsx`](./ai-elements/shimmer.tsx) | 将动态 `motion.create` 收口为模块级静态映射以通过 React Compiler ESLint 校验 |
| [`ai-elements/speech-input.tsx`](./ai-elements/speech-input.tsx) | Ref 同步移入 `useEffect`、脉冲边框与按钮文字改为语义色 `border-destructive/30` / `text-background`，并移除闲置态对 `variant` 的强制覆盖 |

---

## `components/motion/` 与 `components/primitives/`

- **动效原语（`components/motion/`）**：`animated-background`、`magnetic`、`morphing-dialog`、`scroll-progress`、`spotlight`、`text-effect`、`text-loop`、`text-morph`（源自模板与 Motion-Primitives 体系，已适配语义颜色与滚动容器时序）。
- **自写基础控件（`components/primitives/`）**：[`primitives/field.tsx`](./primitives/field.tsx)（`Input`、`Textarea`、`Label` 统一样式包装）。
