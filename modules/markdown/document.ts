import { InputRule, mergeAttributes, Node, type MarkdownLexerConfiguration, type MarkdownRendererHelpers } from '@tiptap/core'
import type { Node as DocumentNode } from '@tiptap/pm/model'
import Image from '@tiptap/extension-image'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { BlockMath, InlineMath } from '@tiptap/extension-mathematics'
import Paragraph from '@tiptap/extension-paragraph'
import { TableKit } from '@tiptap/extension-table'
import StarterKit from '@tiptap/starter-kit'
import { MarkdownCodeBlock, Mermaid } from './code-fence'

export const GithubAlert = Node.create({
  name: 'githubAlert',
  group: 'block',
  content: 'block+',
  defining: true,
  priority: 110,

  addAttributes() {
    return {
      alertType: {
        default: 'note',
        parseHTML: element => element.getAttribute('data-alert-type') ?? 'note',
        renderHTML: attributes => ({ 'data-alert-type': attributes.alertType }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-alert-type]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { role: 'note' }), 0]
  },

  addKeyboardShortcuts() {
    return {
      Backspace: () => {
        const { state, view } = this.editor
        const { selection } = state
        if (!selection.empty) return false
        const { $from } = selection
        if ($from.parentOffset !== 0) return false
        for (let depth = $from.depth; depth >= 1; depth -= 1) {
          if ($from.node(depth).type.name === this.name) {
            // 光标位于提示卡片首位（且首段为空或整个卡片仅剩空段）时，按 Backspace 解除包裹还原为普通段落
            if ($from.index(depth) !== 0) return false
            const alertPos = $from.before(depth)
            const alertNode = $from.node(depth)
            if (alertNode.textContent.trim().length > 0 && $from.parent.textContent.length > 0) {
              return false
            }
            const tr = state.tr.replaceWith(alertPos, alertPos + alertNode.nodeSize, alertNode.content)
            view.dispatch(tr.scrollIntoView())
            return true
          }
        }
        return false
      },
    }
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^>\[!(note|tip|important|warning|caution)\]\s$/i,
        handler: ({ state, range, match }) => {
          const alertType = match[1].toLowerCase()
          const $from = state.doc.resolve(range.from)
          const paragraphStart = $from.before()
          const paragraphEnd = $from.after()
          const alertNode = this.type.create({ alertType }, state.schema.nodes.paragraph.create())
          state.tr.replaceWith(paragraphStart, paragraphEnd, alertNode)
        },
      }),
    ]
  },

  markdownTokenName: 'githubAlert',

  markdownTokenizer: {
    name: 'githubAlert',
    level: 'block',
    start(src: string) {
      return src.search(/(?:^|\n)>[ \t]*\[!(?:note|tip|important|warning|caution)\][ \t]*(?:\r?\n|$)/i)
    },
    tokenize(src: string, _tokens, lexer: MarkdownLexerConfiguration) {
      const headerMatch = /^>[ \t]*\[!(note|tip|important|warning|caution)\][ \t]*(?:\r?\n|$)/i.exec(src)
      if (!headerMatch) return undefined

      const rest = src.slice(headerMatch[0].length)
      const bodyLines: string[] = []
      let consumed = headerMatch[0].length
      const lines = rest.split(/(\r?\n)/)
      for (let i = 0; i < lines.length; i += 2) {
        const line = lines[i] ?? ''
        const newline = lines[i + 1] ?? ''
        if (i === lines.length - 1 && line === '' && newline === '') break
        if (/^>/.test(line)) {
          bodyLines.push(line.replace(/^>[ \t]?/, ''))
          consumed += line.length + newline.length
        } else {
          break
        }
      }

      const innerMarkdown = bodyLines.join('\n').trim() || ''
      const tokens = innerMarkdown ? lexer.blockTokens(innerMarkdown) : []
      return {
        type: 'githubAlert',
        raw: src.slice(0, consumed),
        alertType: headerMatch[1].toLowerCase(),
        tokens,
      }
    },
  },

  parseMarkdown(token, helpers) {
    const content = token.tokens && token.tokens.length > 0
      ? helpers.parseChildren(token.tokens)
      : [{ type: 'paragraph' }]
    return {
      type: this.name,
      attrs: { alertType: token.alertType ?? 'note' },
      content,
    }
  },

  renderMarkdown(node, helpers: MarkdownRendererHelpers) {
    const kind = String(node.attrs?.alertType ?? 'note').toUpperCase()
    const body = helpers.renderChildren(node.content ?? [], '\n\n').trim()
    const quoted = body
      ? body.split('\n').map(line => (line === '' ? '>' : `> ${line}`)).join('\n')
      : '>'
    return `> [!${kind}]\n${quoted}`
  },
})

/**
 * 与全站 `remarkMath({ singleDollarTextMath: false })` 对齐：
 * 行内公式只识别与输出双美元符号 `$$...$$`，避免正文中的 `$5`、`$PATH` 被误吞为公式，
 * 并支持公式内部转义 `\$`（如 `$$price = \$5$$`）。
 */
export const DoubleDollarInlineMath = InlineMath.extend({
  renderMarkdown(node) {
    return `$$${node.attrs?.latex || ''}$$`
  },
  markdownTokenizer: {
    name: 'inlineMath',
    level: 'inline',
    start: (src: string) => src.indexOf('$$'),
    tokenize(src: string) {
      const match = /^\$\$((?:\\\$|[^$\r\n])+?)\$\$(?!\$)/.exec(src)
      if (!match) return undefined
      const latex = match[1].trim()
      if (!latex) return undefined
      return {
        type: 'inlineMath',
        raw: match[0],
        latex,
      }
    },
  },
})

/**
 * 块级公式扩展：支持标准多行 `$$\n...\n$$` 与首尾空白换行解析。
 */
export const DoubleDollarBlockMath = BlockMath.extend({
  markdownTokenizer: {
    name: 'blockMath',
    level: 'block',
    start: (src: string) => src.search(/(?:^|\n)\$\$/),
    tokenize(src: string) {
      const match = /^\$\$[ \t]*\r?\n([\s\S]+?)\r?\n\$\$[ \t]*(?:\r?\n|$)/.exec(src)
        ?? /^\$\$([^$\r\n]+)\$\$[ \t]*(?:\r?\n|$)/.exec(src)
      if (!match) return undefined
      return {
        type: 'blockMath',
        raw: match[0],
        latex: match[1].trim(),
      }
    },
  },
})

export type FootnoteRefEditHandler = (target: {
  pos: number
  identifier: string
  anchor: HTMLElement
}) => void

export const FootnoteRef = Node.create<{ onEdit?: FootnoteRefEditHandler }>({
  name: 'footnoteRef',
  inline: true,
  group: 'inline',
  atom: true,

  addOptions() {
    return {
      onEdit: undefined,
    }
  },

  addAttributes() {
    return {
      identifier: {
        default: '1',
        parseHTML: element => element.getAttribute('data-identifier') ?? '1',
        renderHTML: attributes => ({
          'data-footnote-ref': '',
          'data-identifier': attributes.identifier,
        }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'sup[data-footnote-ref]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'sup',
      mergeAttributes(HTMLAttributes),
      `[${String(node.attrs.identifier ?? '1')}]`,
    ]
  },

  markdownTokenName: 'footnoteRef',

  markdownTokenizer: {
    name: 'footnoteRef',
    level: 'inline',
    start(src: string) {
      return src.indexOf('[^')
    },
    tokenize(src: string) {
      const match = /^\[\^([a-zA-Z0-9_-]+)\](?!:)/.exec(src)
      if (!match) return undefined
      return {
        type: 'footnoteRef',
        raw: match[0],
        identifier: match[1],
      }
    },
  },

  parseMarkdown(token) {
    return {
      type: this.name,
      attrs: { identifier: String(token.identifier ?? '1') },
    }
  },

  renderMarkdown(node) {
    return `[^${String(node.attrs?.identifier ?? '1')}]`
  },
})

export const FootnoteDefinition = Node.create({
  name: 'footnoteDefinition',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      identifier: {
        default: '1',
        parseHTML: element => element.getAttribute('data-identifier') ?? '1',
        renderHTML: attributes => ({
          'data-footnote-definition': '',
          'data-identifier': attributes.identifier,
        }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-footnote-definition]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes), 0]
  },

  markdownTokenName: 'footnoteDefinition',

  markdownTokenizer: {
    name: 'footnoteDefinition',
    level: 'block',
    start(src: string) {
      return src.search(/(?:^|\n)\[\^[a-zA-Z0-9_-]+\]:/)
    },
    tokenize(src: string, _tokens, lexer: MarkdownLexerConfiguration) {
      const match = /^\[\^([a-zA-Z0-9_-]+)\]:[ \t]*([^\r\n]*(?:\r?\n(?:(?: {2,}|\t)[^\r\n]*|(?=[ \t]*\r?\n(?: {2,}|\t))))*)/.exec(src)
      if (!match) return undefined
      const identifier = match[1]
      const body = match[2]
        .split(/\r?\n/)
        .map((line, index) => (index === 0 ? line : line.replace(/^(?: {2,4}|\t)/, '')))
        .join('\n')
        .trim()
      const tokens = body ? lexer.blockTokens(body) : []
      return {
        type: 'footnoteDefinition',
        raw: match[0],
        identifier,
        tokens,
      }
    },
  },

  parseMarkdown(token, helpers) {
    const content = token.tokens && token.tokens.length > 0
      ? helpers.parseChildren(token.tokens)
      : [{ type: 'paragraph' }]
    return {
      type: this.name,
      attrs: { identifier: String(token.identifier ?? '1') },
      content,
    }
  },

  renderMarkdown(node, helpers: MarkdownRendererHelpers) {
    const id = String(node.attrs?.identifier ?? '1')
    const rendered = helpers.renderChildren(node.content ?? [], '\n\n').trim()
    if (!rendered) return `[^${id}]:`
    const lines = rendered.split('\n')
    return [`[^${id}]: ${lines[0]}`, ...lines.slice(1).map(line => (line ? `  ${line}` : ''))].join('\n')
  },
})

export function isAllowedImageSrc(src: unknown): src is string {
  if (typeof src !== 'string') return false
  const trimmed = src.trim()
  return /^\/media\/[a-zA-Z0-9_-]+$/i.test(trimmed) || /^https?:\/\//i.test(trimmed)
}

export type AnchoredImageOptions = {
  inline: boolean
  allowBase64: boolean
  HTMLAttributes: Record<string, unknown>
  resize: false
  onDisallowedImage?: (src: string) => void
}

export const MarkdownImage = Image.extend<AnchoredImageOptions>({
  addOptions() {
    return {
      ...this.parent?.(),
      inline: false,
      allowBase64: false,
      HTMLAttributes: {},
      resize: false,
      onDisallowedImage: undefined,
    }
  },

  parseMarkdown(token, helpers) {
    if (!isAllowedImageSrc(token.href)) {
      this.options.onDisallowedImage?.(String(token.href ?? token.raw ?? ''))
      return helpers.createTextNode(token.raw ?? '')
    }
    return {
      type: this.name,
      attrs: {
        src: token.href,
        alt: token.text ?? '',
        title: token.title ?? null,
      },
    }
  },

  renderHTML({ HTMLAttributes }) {
    if (!isAllowedImageSrc(HTMLAttributes.src)) {
      return ['span', { class: 'text-xs font-mono text-muted-foreground' }, String(HTMLAttributes.alt ?? '')]
    }
    return ['img', mergeAttributes(this.options.HTMLAttributes, HTMLAttributes)]
  },
}).configure({
  inline: true,
  allowBase64: false,
})

const upstreamTaskListTokenizer = TaskList.config.markdownTokenizer

/**
 * 修复 `@tiptap/extension-list` 中 TaskList tokenizer `start()` 缺少多行起点匹配的问题：
 * 原生实现仅检查文本开头，导致正文第二段之后的 `- [ ]` 任务列表无法被识别为 `taskList`。
 */
export const GfmTaskList = TaskList.extend({
  markdownTokenizer: upstreamTaskListTokenizer
    ? {
        ...upstreamTaskListTokenizer,
        start(src: string) {
          const match = /(?:^|\n)([ \t]*[-+*]\s+\[[ xX]\]\s+)/.exec(src)
          if (!match) return -1
          return match.index + (match[0].startsWith('\n') ? 1 : 0)
        },
      }
    : undefined,
})

// 本站图片是行内节点，独立图片与行内图片都需要合法的段落父节点。
const MarkdownParagraph = Paragraph.extend({
  parseMarkdown(token, helpers) {
    if (token.tokens?.length === 1 && token.tokens[0].type === 'image') {
      return helpers.createNode(this.name, {}, helpers.parseInline(token.tokens))
    }
    if (!this.parent) throw new Error('缺少段落解析器。')
    return this.parent(token, helpers)
  },
})

export const markdownOptions = { gfm: true, breaks: false }

/** 一份文章语法表。编辑器仅在节点上增加交互，不另行定义解析规则。 */
export const documentNodes = {
  paragraph: MarkdownParagraph,
  starter: StarterKit.configure({
    paragraph: false, codeBlock: false, trailingNode: false,
    link: { openOnClick: false, autolink: true, HTMLAttributes: { target: null } },
  }),
  code: MarkdownCodeBlock,
  mermaid: Mermaid,
  tables: TableKit.configure({ table: { resizable: false } }),
  tasks: GfmTaskList,
  taskItem: TaskItem.configure({ nested: true, HTMLAttributes: { 'data-type': 'taskItem' } }),
  inlineMath: DoubleDollarInlineMath.configure({ katexOptions: { strict: 'ignore', throwOnError: false } }),
  blockMath: DoubleDollarBlockMath.configure({ katexOptions: { strict: 'ignore', throwOnError: false, displayMode: true } }),
  alert: GithubAlert,
  reference: FootnoteRef,
  definition: FootnoteDefinition,
  image: MarkdownImage,
}

type Footnote = { number: number; references: DocumentNode[] }
// ProseMirror 文档不可变。同一份文档的所有引用和定义共用一次编号结果。
const footnotes = new WeakMap<DocumentNode, Map<string, Footnote>>()

export function footnoteFor(doc: DocumentNode, identifier: string): Footnote {
  let index = footnotes.get(doc)
  if (!index) {
    const entries = new Map<string, Footnote>()
    const definitions: string[] = []
    doc.descendants(node => {
      const id = node.attrs.identifier
      if (node.type.name === 'footnoteRef') {
        const item = entries.get(id) ?? { number: entries.size + 1, references: [] }
        item.references.push(node)
        entries.set(id, item)
      } else if (node.type.name === 'footnoteDefinition') definitions.push(id)
    })
    for (const id of definitions) {
      if (!entries.has(id)) entries.set(id, { number: entries.size + 1, references: [] })
    }
    index = entries
    footnotes.set(doc, entries)
  }
  return index.get(identifier) ?? { number: 1, references: [] }
}
