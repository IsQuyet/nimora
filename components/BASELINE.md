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
| [`ui/sheet.tsx`](./ui/sheet.tsx) | shadcn `sheet`（`9fcf23c` 引入） | 支持 `side: 'left' | 'right'`，适配桌面与移动端抽屉宽度及 `bg-popover` / `bg-overlay` |

---

## `components/motion/` 与 `components/primitives/`

- **动效原语（`components/motion/`）**：`animated-background`、`magnetic`、`morphing-dialog`、`scroll-progress`、`spotlight`、`text-effect`、`text-loop`、`text-morph`（源自模板与 Motion-Primitives 体系，已适配语义颜色与滚动容器时序）。
- **自写基础控件（`components/primitives/`）**：[`primitives/field.tsx`](./primitives/field.tsx)（`Input`、`Textarea`、`Label` 统一样式包装）。
