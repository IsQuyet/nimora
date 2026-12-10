import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { visit } from 'unist-util-visit'
import { BLOG_PATH_PREFIX } from '@/lib/routes'
import { markdownRemarkPlugins, markdownRehypeOptions } from '@/modules/markdown/syntax'
import { postIdSchema } from '../model'

const parser = unified().use(remarkParse).use(markdownRemarkPlugins).use(remarkRehype, markdownRehypeOptions)

/**
 * 从 Markdown 链接 href 中提取合法的站内文章 UUID（仅匹配 `/blog/<uuid>`，支持 `#hash` 与 `?query`）。
 * 外部链接、非 UUID 路径或深层子路径均返回 null，不阻断文章发布。
 */
export function postIdFromHref(href: string): string | null {
  const trimmed = href.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null
  let pathname: string
  try {
    pathname = new URL(trimmed, 'https://nimora.invalid').pathname
  } catch {
    return null
  }
  if (!pathname.startsWith(BLOG_PATH_PREFIX)) return null
  const candidate = pathname.slice(BLOG_PATH_PREFIX.length)
  if (!candidate || candidate.includes('/')) return null
  const parsed = postIdSchema.safeParse(candidate)
  if (!parsed.success) return null
  return parsed.data.toLowerCase()
}

/**
 * 通过 Markdown AST 提取正文内真实渲染为 `<a href>` 的站内文章链接：
 * - 自动忽略代码块与行内代码中的示例文本；
 * - 过滤自引用并按正文首次出现顺序去重。
 */
export function extractPostLinkIds(source: string, selfPostId?: string): string[] {
  const tree = parser.runSync(parser.parse(source))
  const normalizedSelf = selfPostId?.toLowerCase()
  const ids: string[] = []
  const seen = new Set<string>()

  visit(tree, 'element', node => {
    if (node.tagName !== 'a' || typeof node.properties.href !== 'string') return
    const targetId = postIdFromHref(node.properties.href)
    if (!targetId || targetId === normalizedSelf || seen.has(targetId)) return
    seen.add(targetId)
    ids.push(targetId)
  })

  return ids
}
