# `components/` 基线与目录索引

> 本文件记录 `components/` 下外部 CLI 组件与站点自有基础层的基线及定制点，便于后续执行 `npx shadcn@latest diff` 或更新 `AI Elements` 时快速核对差异。目录放置准则见根目录 [`AGENTS.md`](../AGENTS.md)。

## 1. 目录职责分工

| 目录 | 归属与来源 | 边界约束 |
| --- | --- | --- |
| `components/ui/` | `npx shadcn@latest` 官方 CLI 托管（配置见 [`components.json`](../components.json)，style: `new-york`） | 禁止引入 `motion` 与业务逻辑（ESLint 拦截） |
| `components/ai-elements/` | `npx shadcn@latest add @ai-elements/<name>` 托管 | 严禁使用 Tailwind 色板字面色；不引用 `modules/` |
| `components/motion/` | 站点动效与视效增强层（Motion / Motion-Primitives） | 仅做纯视觉与交互增强，不耦合业务模型 |
| `components/layout/` | 全站版式骨架 | 允许组合基础组件，不直接读取业务存储 |
| `components/icons/` | 品牌与外部平台 SVG 图标（Simple Icons CC0） | 仅放无业务逻辑的纯 SVG 组件与图标匹配工具 |
| `components/primitives/` | 极少数无法由外部 CLI 承接的跨模块自写控件 | 无业务逻辑与领域文案（当前为空，已全部收敛回 `components/ui/`） |

---

## 2. `components/ui/` 基线记录（shadcn/ui）

全目录统一将 `cn` 导入收敛为 `@/lib/utils`，且所有色彩遵循 `app/globals.css` 语义变量。

| 组件 | 定制程度 | 本地站点调整摘要 |
| --- | --- | --- |
| [`button.tsx`](./ui/button.tsx) | 深度定制 | 改为站点胶囊圆角 `rounded-full`、`select-none`；新增 `quiet`（`rounded-md`）变体与 `icon-sm`、`text`（扩展热区）尺寸；`outline` / `ghost` 对齐 v4 深色通透底面（`dark:bg-input/30`、`dark:hover:bg-accent/*`）并原生支持 `aria-[pressed=true]` 与 `data-[state=on]`；`icon` / `lg` 图标尺寸对齐 `18px`，其余对齐 `16px`；通过 `@/components/motion/magnetic`（`asChild` 零额外包裹层）自动为实体外形常规按钮（`default` / `outline` / `secondary` / `destructive` 且非 `icon` / `icon-sm` / `text` / `disabled`）启用轻度磁吸，支持 `magnetic` 显式覆盖 |
| [`toggle.tsx`](./ui/toggle.tsx)、[`toggle-group.tsx`](./ui/toggle-group.tsx) | 局部定制 | 新增 `segmented` 变体（浅色为浅灰底槽 `bg-muted/80` + 纯白实心浮块 `bg-background`；深色保持同向光影，采用深黑凹槽 `dark:bg-background/80` + 亮灰实心浮块 `dark:bg-secondary`，亮暗均无外边框，外槽 `h-9 p-1 items-stretch auto-rows-fr` 配内项 `h-full` 保证 Flex/Grid 下四边严格等距居中，全项统一保留 `hover:bg-accent` 悬停反馈），统一承接偏好设置与版本对比分段切换 |
| [`alert.tsx`](./ui/alert.tsx) | 局部定制 | 统一圆角 `rounded-xl`；`default` 使用 `bg-muted/40`，`destructive` 使用 `border-destructive/40 bg-destructive/5 text-destructive` |
| [`card.tsx`](./ui/card.tsx) | 局部定制 | 默认卡片改为站点静谧无重阴影风格（`rounded-2xl border bg-card p-5 gap-5`） |
| [`alert-dialog.tsx`](./ui/alert-dialog.tsx)、[`dialog.tsx`](./ui/dialog.tsx)、[`sheet.tsx`](./ui/sheet.tsx) | 局部定制 | 遮罩与面板统一改为 `bg-overlay` / `bg-popover`；`dialog` 关闭钮复用 `Button variant="ghost" size="icon"`；`sheet` 支持 `side: 'left' | 'right' | 'bottom'` |
| [`dropdown-menu.tsx`](./ui/dropdown-menu.tsx) | 局部定制 | 精简导出；`DropdownMenuRadioItem` 增加右置 `CheckIcon`，`DropdownMenuItem` 支持 `aria-[current=page]` / `data-[active=true]` 及悬停图标色同步 |
| [`command.tsx`](./ui/command.tsx)、[`select.tsx`](./ui/select.tsx)、[`input.tsx`](./ui/input.tsx)、[`input-group.tsx`](./ui/input-group.tsx)、[`textarea.tsx`](./ui/textarea.tsx) | 局部定制 | 统一列表项圆角 `rounded-lg`、`cursor-pointer` 与 `SelectTrigger` hover 反馈；`SelectContent` 默认 `position="popper"`、外框圆角改为 `rounded-xl` 与内项 `rounded-lg` 保持同心圆角并移除多余固定视口高度；`Input` 与 `Textarea` 移除上游实心反色 `selection:bg-primary selection:text-primary-foreground`，统一继承 `app/globals.css` 半透明 `::selection`；`InputGroupAddon` 支持点击聚焦内嵌 `textarea` |
| [`badge.tsx`](./ui/badge.tsx)、[`carousel.tsx`](./ui/carousel.tsx)、[`checkbox.tsx`](./ui/checkbox.tsx)、[`skeleton.tsx`](./ui/skeleton.tsx)、[`sonner.tsx`](./ui/sonner.tsx)、[`switch.tsx`](./ui/switch.tsx) | 轻量适配 | `badge` 危险态改用语义 `text-background dark:text-foreground`；`carousel` 使用 `useSyncExternalStore` 订阅 Embla 状态以通过 React Compiler 校验；`skeleton` 改用中性 `bg-muted`；`sonner` 为成功/错误图标补齐语义色 `text-primary` / `text-destructive`；`checkbox` / `switch` 补齐 `cursor-pointer` |
| [`button-group.tsx`](./ui/button-group.tsx)、[`collapsible.tsx`](./ui/collapsible.tsx)、[`hover-card.tsx`](./ui/hover-card.tsx)、[`label.tsx`](./ui/label.tsx)、[`popover.tsx`](./ui/popover.tsx)、[`separator.tsx`](./ui/separator.tsx)、[`spinner.tsx`](./ui/spinner.tsx)、[`tooltip.tsx`](./ui/tooltip.tsx) | 上游原版 | 保持上游原版行为与 API，仅统一 `@/lib/utils` 导入与语义变量 |

---

## 3. `components/ai-elements/` 基线记录（Vercel AI Elements）

| 组件 | 定制程度 | 本地兼容适配摘要 |
| --- | --- | --- |
| [`conversation.tsx`](./ai-elements/conversation.tsx)、[`message.tsx`](./ai-elements/message.tsx)、[`model-selector.tsx`](./ai-elements/model-selector.tsx)、[`reasoning.tsx`](./ai-elements/reasoning.tsx) | 上游原版 | 保持上游原版行为（自动滚底、消息分栏、可搜索模型弹窗、流式推理折叠） |
| [`prompt-input.tsx`](./ai-elements/prompt-input.tsx) | 轻量适配 | 保持上游原版行为；剥离前端临时 `id` 时改用浅拷贝 `delete` 消除未用变量警告 |
| [`shimmer.tsx`](./ai-elements/shimmer.tsx) | 轻量适配 | 将动态 `motion.create` 收口为模块级静态映射以通过 React Compiler ESLint 校验 |
| [`speech-input.tsx`](./ai-elements/speech-input.tsx) | 轻量适配 | Ref 同步移入 `useEffect`；脉冲边框与文字改为语义色 `border-destructive/30` / `text-background`，移除闲置态对 `variant` 的强制覆盖 |

---

## 4. 站点自有基础层

| 目录 | 包含组件 | 职责与要点 |
| --- | --- | --- |
| `components/motion/` | `animated-background`、`magnetic`、`morphing-dialog`、`motion-provider`、`scroll-progress`、`spotlight`、`text-effect`、`text-loop`、`text-morph` | 全站动效与减弱动效实时同步（`AppMotionProvider` + `useReducedMotionPreference`）；`magnetic` 支持 `asChild` 直接挂载目标节点、宽按钮自适应感应半径、最大位移限幅、细指针保护与设备像素取整防文字重栅格化抖动；`animated-background` 支持键盘 `focus` 联动与 `fullWidth` |
| `components/layout/` | `canvas`、`floating-dock`、`overlay-scrollbar`、`page-header`、`panes`、`settings-nav` | 全站 1200px 12 列画布、页头骨架、双栏分屏、设置侧栏、统一悬浮胶囊与覆盖式滚动条 |
| `components/icons/` | [`brand-icons.tsx`](./icons/brand-icons.tsx) | 基于 Simple Icons (CC0) 与 `@lobehub/icons-static-svg` (MIT) 封装的社交平台与正版 AI 模型 SVG 图标及声明式匹配组件 |
| `components/primitives/` | （当前为空） | 仅保留给未来确需跨模块自写且无外部 CLI 对应的基础控件 |
