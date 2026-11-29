import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import type { Options as RemarkRehypeOptions } from 'remark-rehype'
import type { PluggableList } from 'unified'
import { remarkAlerts } from './alerts'

/**
 * 数学公式只认 `$$…$$`（行内与独立成块都用双美元符号），关闭单个 `$` 的行内公式，
 * 避免「价格 $5 到 $10」这类普通文字被误判为公式。
 */
export const markdownRemarkPlugins = [
  remarkGfm,
  [remarkMath, { singleDollarTextMath: false }],
  remarkAlerts,
] satisfies PluggableList
export const markdownRehypeOptions = { allowDangerousHtml: true } satisfies RemarkRehypeOptions
