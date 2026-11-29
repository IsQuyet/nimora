import type { ElementContent } from 'hast'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import type { Options as RemarkRehypeOptions } from 'remark-rehype'
import type { PluggableList } from 'unified'
import { remarkAlerts } from './alerts'
import { FOOTNOTE_BACK_ICON, lucideHastSvg } from './icons'

/**
 * 数学公式只认 `$$…$$`（行内与独立成块都用双美元符号），关闭单个 `$` 的行内公式，
 * 避免「价格 $5 到 $10」这类普通文字被误判为公式。
 */
export const markdownRemarkPlugins = [
  remarkGfm,
  [remarkMath, { singleDollarTextMath: false }],
  remarkAlerts,
] satisfies PluggableList

export const markdownRehypeOptions = {
  allowDangerousHtml: true,
  footnoteBackContent(_, rereferenceIndex) {
    // 使用单色内联 SVG 替代裸 Unicode `↩`，避免系统 Emoji 字体将其渲染成彩色图标。
    const children: ElementContent[] = [lucideHastSvg(14, FOOTNOTE_BACK_ICON)]
    if (rereferenceIndex > 1) {
      children.push({
        type: 'element',
        tagName: 'sup',
        properties: {},
        children: [{ type: 'text', value: String(rereferenceIndex) }],
      })
    }
    return children
  },
} satisfies RemarkRehypeOptions
