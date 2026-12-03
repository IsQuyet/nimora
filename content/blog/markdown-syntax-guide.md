---
id: 8b9e6c1a-4c3b-4e92-9f41-2d8a7f5e3c10
title: Markdown 语法示范
description: 一篇覆盖 Nimora 全部受支持 Markdown 语法的示范文章：标题目录、文本样式、列表、任务清单、表格、代码高亮、脚注与图片，部署后可自由编辑或删除。
format: nimora-post/v1
---

这是一篇内置的语法示范文章，每一节都对应渲染器真实支持的一种写法。想看某个效果是怎么写出来的，可以在 `/admin/posts` 打开本文，点击工具栏「复制 Markdown」或导出文件对照阅读。看完之后直接编辑或删除它即可。

> 文章标题来自 front matter 的 `title`，所以正文从二级标题（`##`）开始写，不需要再写一级标题。

## 标题与自动目录

正文里的 `##`、`###` 等标题会被提取成阅读页右侧的目录（Table of Contents），同时每个标题末尾会自动生成 `#` 锚点链接，方便分享某一节的地址。

### 三级标题

层级建议不超过三级。标题层级跳跃（例如 `##` 直接到 `####`）会让目录结构变得难读。

## 文本样式

### 常用格式

- **加粗**：`**加粗**`
- *斜体*：`*斜体*`
- ~~删除线~~：`~~删除线~~`
- 行内代码：`` `const ready = true` ``

连续两行之间留一个空行才会分成两个段落；段落内的单个换行会被当作同一段文字。

### 转义字符

- \*这不是斜体\*：`\*这不是斜体\*`
- \\反斜杠：`\\反斜杠`

## 链接

- 站内链接：前往 [画廊](/gallery) 或 [站内搜索](/search)
- 站外链接：[Nimora 仓库](https://github.com/IsQuyet/nimora)
- 自动识别的链接：直接写 https://github.com/IsQuyet/nimora 也会变成可点击链接

## 引用

> 引用块适合高亮核心观点或摘录一段结论。
>
> 它可以包含多个段落，也可以嵌套 **强调** 与 `行内代码`。
>
> > 引用还可以再嵌套一层。

## 提示块

在引用块的第一行写上类型标记，就会变成带标题和色条的提示块。支持 `NOTE`、`TIP`、`IMPORTANT`、`WARNING` 和 `CAUTION` 五种类型，标记不区分大小写：

> [!NOTE]
> 补充说明或背景信息。

> [!TIP]
> 可以提高效率的小技巧。

> [!IMPORTANT]
> 必须知道的关键信息。

> [!WARNING]
> 需要注意的风险，忽略它可能会出问题。

> [!CAUTION]
> 可能造成数据丢失或不可逆后果的操作。

标记必须单独占引用块的第一行，同一行后面再写文字，或者写了不认识的类型，都会按普通引用显示。提示块里可以继续写多个段落、列表和代码块。

## 列表

无序列表与多级嵌套：

- 第一项
  - 嵌套的子项
    - 再深一层
- 第二项

有序列表：

1. 第一步
2. 第二步
   1. 子步骤 A
   2. 子步骤 B
3. 第三步

## 任务清单

任务清单适合写进度或检查项，勾选状态只在文章里展示，不能在阅读页点击修改。

- [x] 部署站点
- [x] 配置管理员登录
- [ ] 配置图片存储
- [ ] 写下第一篇文章

## 表格

表格用竖线分隔，第二行的冒号控制对齐方式（左对齐、居中、右对齐）：

| 能力 | 数据存放位置 | 对齐示例 |
| :--- | :---: | ---: |
| 文章与修订历史 | PostgreSQL | 左 / 中 / 右 |
| 图片与画廊 | 本地 `.data/media` 或 S3 / R2 | 自动转码为 WebP |
| 站点资料 | `site_settings` 与 `site_entries` | 支持 JSON 导入导出 |

## 代码

行内代码用单个反引号，代码块用三个反引号并标明语言，由 Shiki 进行语法高亮。代码围栏还支持附加元数据：`title="文件名"`（显示在代码块顶栏）、`{1,3}` / `{2-4}`（高亮指定行）与 `showLineNumbers`（显示行号）。

```typescript title="greet.ts" {3-5} showLineNumbers
type Greeting = { name: string }

export function greet({ name }: Greeting): string {
  return `Hello, ${name}.`
}
```

```bash
npm run db:import
npm run db:post-file -- export <postId> ./out.md --published
```

```json
{
  "format": "nimora-site/v1",
  "name": "Your Name"
}
```

```diff
- const title = 'Draft'
+ const title = 'Published'
```

内置的高亮语言包括 `javascript`、`typescript`、`jsx`、`tsx`、`rust`、`shellscript`（别名 `bash`、`sh`）、`sql`、`json`、`jsonc`、`yaml`、`toml`、`ini`、`markdown`、`html`、`xml`、`vue`、`css`、`scss`、`less`、`graphql`、`diff`、`python`、`go`、`c`、`cpp`、`java`、`kotlin`、`swift`、`ruby`、`php`、`csharp`（别名 `cs`）、`dockerfile`、`nginx` 与 `powershell`。没有标语言或语言不在列表内时，按纯文本显示。

## 数学公式

用 `$$` 包裹 LaTeX 写公式，由 KaTeX 渲染。独立成块时，`$$` 各占一行：

```markdown
$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$
```

渲染效果：

$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$

放在句子中间就是行内公式，例如质能方程 $$E = mc^2$$ 描述了质量与能量的关系。

公式只认双美元符号 `$$`，单个 `$` 不会触发公式，所以像"价格从 $5 涨到 $10"这样的文字会照常显示。公式有语法错误时，只会在那一处显示错误信息，不影响整篇文章。

## 流程图（Mermaid）

把代码围栏的语言写成 `mermaid`，内容就会渲染成图。适合画流程图、时序图、状态图和关系图，语法见 [Mermaid 文档](https://mermaid.js.org/)：

````markdown
```mermaid
flowchart LR
  A[写文章] --> B{预览}
  B -->|满意| C[发布]
  B -->|需要修改| A
```
````

渲染效果：

```mermaid
flowchart LR
  A[写文章] --> B{预览}
  B -->|满意| C[发布]
  B -->|需要修改| A
```

保存或发布文章时，后台编辑器会在本地预渲染亮暗双主题的安全消毒静态 SVG 并缓存入库，因此已预渲染文章的公开阅读页零 Mermaid 运行时、零布局抖动；若遇到尚未预渲染的文章（如首次导入或示例文章），公开页会按需懒加载安全沙箱渲染兜底，语法有误时则降级显示源码并给出提示。

## 脚注

脚注适合放补充说明和出处，文末会自动汇总并提供返回链接。[^note] 同一个脚注也可以被多次引用。[^note]

## 分隔线

三个或更多的短横线会渲染成一条分隔线：

---

## 图片

在后台编辑器里上传图片后，会自动插入如下格式的站内图片引用：

```markdown
![图片说明](/media/<media-uuid>)
```

未发布草稿中引用的图片只有管理员本人可见，文章发布后会自动加入公开访问白名单。需要先在 `/admin/settings/storage` 配置图片存储（本地磁盘，或 S3 / Cloudflare R2）。

## 不支持的写法

- **原始 HTML** 会被忽略，不会渲染。需要排版效果时请使用上面的 Markdown 语法。
- **`==高亮==`、emoji 短码（如 `:smile:`）与定义列表** 不是标准 Markdown 语法，不会被识别。

写完之后想了解站内可视化编辑器的全部操作与快捷键，可查看 [可视化编辑器使用指南](/blog/c4f82e9b-6d17-4a53-8e21-9b3c4d5e6f70)；想了解如何把站点部署到线上，可以接着看 [部署教程](/blog/9a4f6cd8-744f-4c2b-b45c-b9594b2be761)。

[^note]: 这是脚注的正文。脚注内容会统一显示在文章末尾。
