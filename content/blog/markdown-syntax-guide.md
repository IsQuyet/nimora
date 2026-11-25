---
id: 8b9e6c1a-4c3b-4e92-9f41-2d8a7f5e3c10
title: Markdown 排版与语法支持示例
description: 集中演示 Nimora 支持的 Markdown、GFM 表格、任务清单、标题目录锚点与代码高亮语法，部署后可自由编辑或删除。
format: nimora-post/v1
---

这是一篇内置的示例文章，用来展示当前站点支持的 Markdown 渲染与排版效果。你可以在 `/admin` 后台直接编辑或删除它。

## 标题与自动目录

阅读页右侧（桌面端）会自动提取正文里的各级标题生成目录（Table of Contents），并在每个标题末尾自动生成 `#` 锚点链接。

### 文本样式与链接

正文支持 **加粗强调**、*斜体*、~~删除线~~、行内代码 `const ready = true`，以及站内外链接，例如前往 [画廊页面](/gallery) 或 [站内搜索](/search)。

> 引用块适合用来高亮核心观点或摘录一段结论。支持在引用中嵌套强调与行内代码。

## 列表与任务清单（GFM）

- **标准无序列表**：适合罗列功能点
  - 支持多级嵌套缩进
  - 与顺序列表混用
- **任务清单**：
  - [x] 数据库已初始化并完成建表
  - [x] 文章导入与修订历史已打通
  - [ ] 按需配置 GitHub OAuth 与 S3 / R2 对象存储

1. 第一步：在 [站点设置](/admin/site) 填写个人简介与项目资料。
2. 第二步：通过 `/admin` 创建草稿或导入本地 `.md` 文件。

## 表格（GFM）

| 能力模块 | 数据存储位置 | 说明 |
| --- | --- | --- |
| 文章与修订 | PostgreSQL | 支持草稿隔离、版本对比与历史恢复 |
| 图片与画廊 | 本地 `.data/media` 或 S3 / R2 | 自动校验尺寸并转码为 WebP |
| 站点资料 | `site_settings` / `site_entries` | 可视化编辑，并支持 `site.json` 导入导出 |

## 代码块语法高亮

渲染管线内置 Shiki 代码高亮（使用无代码语言标识时默认按 `plaintext` 渲染）：

```typescript
export function greet(name: string): string {
  return `Hello, ${name}.`
}
```

```bash
npm run db:import
npm run db:post-file -- export 8b9e6c1a-4c3b-4e92-9f41-2d8a7f5e3c10 ./out.md --published
```

## 站内图片说明

当开启图片存储（自托管本地盘或 S3 / Cloudflare R2）后，在后台编辑器上传图片会自动生成如下 Markdown 引用格式：

```markdown
![图片说明](/media/<media-uuid>)
```

未发布草稿中引用的图片仅管理员本人可见；点击发布后会自动关联到公开访问白名单。
