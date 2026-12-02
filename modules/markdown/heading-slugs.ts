import { unified } from 'unified'
import rehypeSlug from 'rehype-slug'
import type { Root } from 'hast'

const slugOnlyProcessor = unified().use(rehypeSlug)

/**
 * 为一组已知层级的纯文本标题生成与正文渲染完全一致的去重锚点 id。
 * 拆分为独立轻量模块，避免客户端富文本编辑器连带引入 remark-parse / remark-rehype 解析链。
 */
export function assignHeadingIds(items: readonly { depth: 2 | 3; text: string }[]): string[] {
  if (items.length === 0) return []
  const root: Root = {
    type: 'root',
    children: items.map(item => ({
      type: 'element',
      tagName: item.depth === 2 ? 'h2' : 'h3',
      properties: {},
      children: [{ type: 'text', value: item.text }],
    })),
  }
  const slugged = slugOnlyProcessor.runSync(root) as Root
  return slugged.children.map(node =>
    node.type === 'element' && typeof node.properties?.id === 'string' ? node.properties.id : '',
  )
}
