import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import remarkParse from 'remark-parse'
import { unified } from 'unified'
import {
  computeBlockDiffFromBlocks,
  type MarkdownBlock,
  type MarkdownBlockDiffResult,
  type MarkdownBlockKind,
} from '@/lib/text-diff'

type AstNode = {
  type: string
  value?: string
  depth?: number
  lang?: string | null
  meta?: string | null
  ordered?: boolean | null
  start?: number | null
  checked?: boolean | null
  url?: string | null
  alt?: string | null
  title?: string | null
  align?: Array<string | null> | null
  identifier?: string
  label?: string
  children?: AstNode[]
  position?: {
    start?: { offset?: number }
    end?: { offset?: number }
  }
}

const astProcessor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath, { singleDollarTextMath: false })

function normalizeWhitespace(value: string): string {
  return value.replace(/\r\n?/g, '\n')
}

function isAlertBlockquote(node: AstNode): boolean {
  if (node.type !== 'blockquote' || !Array.isArray(node.children) || node.children.length === 0) {
    return false
  }
  const first = node.children[0]
  if (first.type !== 'paragraph' || !Array.isArray(first.children) || first.children.length === 0) {
    return false
  }
  const firstText = first.children[0]
  return firstText.type === 'text' && /^\[!(?:note|tip|important|warning|caution)\](?:\s|$)/i.test(firstText.value ?? '')
}

function isImageOnlyParagraph(node: AstNode): boolean {
  if (node.type !== 'paragraph' || !Array.isArray(node.children)) return false
  const meaningful = node.children.filter(child => !(child.type === 'text' && (child.value ?? '').trim() === ''))
  return meaningful.length === 1 && meaningful[0].type === 'image'
}

function mapAstNodeKind(node: AstNode): MarkdownBlockKind {
  switch (node.type) {
    case 'heading':
      return 'heading'
    case 'code':
      return 'code'
    case 'math':
      return 'math'
    case 'table':
      return 'table'
    case 'blockquote':
      return isAlertBlockquote(node) ? 'alert' : 'blockquote'
    case 'list':
      return 'list'
    case 'thematicBreak':
      return 'hr'
    case 'paragraph':
      return isImageOnlyParagraph(node) ? 'image' : 'paragraph'
    default:
      return 'paragraph'
  }
}

/**
 * 将 mdast 节点规范化为剥离源码格式差异的纯语义结构：
 * - 消除 `*`/`-`/`+` 列表符、`__`/`**` 粗体、`_`/`*` 斜体、表格对齐空格、连续空行、围栏长度差异；
 * - 保留标题层级、代码块语言与 meta、公式内容、链接/图片目标、任务清单勾选态与表格对齐语义。
 */
function canonicalizeAstNode(node: AstNode): Record<string, unknown> {
  const out: Record<string, unknown> = { type: node.type }

  if (typeof node.value === 'string') {
    // 代码块对缩进敏感（如 Python / YAML），保留原样缩进不 trim；公式仍忽略首尾空白。
    out.value =
      node.type === 'math' || node.type === 'inlineMath'
        ? normalizeWhitespace(node.value).trim()
        : normalizeWhitespace(node.value)
  }
  if (typeof node.depth === 'number') out.depth = node.depth
  if (node.lang) out.lang = node.lang.trim().toLowerCase()
  if (node.meta && node.meta.trim()) out.meta = node.meta.trim()
  if (typeof node.ordered === 'boolean') out.ordered = node.ordered
  if (node.ordered && typeof node.start === 'number' && node.start !== 1) out.start = node.start
  if (typeof node.checked === 'boolean') out.checked = node.checked
  if (node.url) out.url = node.url.trim()
  if (node.alt) out.alt = node.alt
  if (node.title) out.title = node.title
  if (Array.isArray(node.align)) {
    out.align = node.align.map(entry => entry ?? null)
  }
  if (node.identifier) out.identifier = node.identifier.toLowerCase()

  if (Array.isArray(node.children) && node.children.length > 0) {
    out.children = node.children.map(canonicalizeAstNode)
  }

  return out
}

function extractAstPlainText(node: AstNode): string {
  if (node.type === 'image') {
    return node.alt || node.url || ''
  }
  if (typeof node.value === 'string') {
    return node.value
  }
  if (!Array.isArray(node.children) || node.children.length === 0) {
    return ''
  }
  const separator =
    node.type === 'list' || node.type === 'blockquote' || node.type === 'table'
      ? '\n'
      : node.type === 'tableRow'
        ? ' | '
        : ''
  return node.children.map(extractAstPlainText).filter(Boolean).join(separator)
}

/**
 * 将 Markdown 源码解析为带 AST 规范化语义指纹的顶级语义块数组。
 * 只要两段 Markdown 渲染结果等价，其顶级块的 `semanticKey` 完全一致，不产生虚假 Diff。
 */
export function parseSemanticMarkdownBlocks(source: string): MarkdownBlock[] {
  const normalized = normalizeWhitespace(source)
  if (!normalized.trim()) return []

  const tree = astProcessor.parse(normalized) as unknown as AstNode
  const children = Array.isArray(tree.children) ? tree.children : []

  return children.map(node => {
    const startOffset = node.position?.start?.offset
    const endOffset = node.position?.end?.offset
    const slice =
      typeof startOffset === 'number' && typeof endOffset === 'number' && endOffset >= startOffset
        ? normalized.slice(startOffset, endOffset).trim()
        : extractAstPlainText(node)

    const kind = mapAstNodeKind(node)
    return {
      kind,
      raw: slice,
      semanticKey: JSON.stringify(canonicalizeAstNode(node)),
      text: extractAstPlainText(node).trim() || slice,
      ...(kind === 'heading' ? { level: node.depth ?? 1 } : {}),
      ...(kind === 'code' && node.lang ? { language: node.lang.trim() } : {}),
    }
  })
}

export function areMarkdownSemanticallyEqual(before: string, after: string): boolean {
  if (before === after) return true
  const left = parseSemanticMarkdownBlocks(before)
  const right = parseSemanticMarkdownBlocks(after)
  if (left.length !== right.length) return false
  return left.every((block, idx) => block.kind === right[idx].kind && block.semanticKey === right[idx].semanticKey)
}

/**
 * 基于统一 Markdown AST 规范化的顶级块级语义 Diff。
 * 彻底消除 `*`/`-`、`__`/`**`、表格对齐空格与多余空行导致的虚假红绿噪音。
 */
export function computeSemanticBlockDiff(
  before: string,
  after: string,
  contextBlocks = 1,
): MarkdownBlockDiffResult {
  const oldBlocks = parseSemanticMarkdownBlocks(before)
  const newBlocks = parseSemanticMarkdownBlocks(after)
  return computeBlockDiffFromBlocks(oldBlocks, newBlocks, contextBlocks)
}
