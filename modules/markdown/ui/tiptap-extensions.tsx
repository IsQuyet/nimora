'use client'

import { useContext, useEffect, useState } from 'react'
import { Extension, InputRule, mergeAttributes, Node, type MarkdownLexerConfiguration, type MarkdownRendererHelpers } from '@tiptap/core'
import Image from '@tiptap/extension-image'
import { TaskList } from '@tiptap/extension-list'
import { BlockMath, InlineMath } from '@tiptap/extension-mathematics'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import {
  AlertTriangleIcon,
  CornerUpLeftIcon,
  InfoIcon,
  LightbulbIcon,
  MessageSquareWarningIcon,
  OctagonAlertIcon,
  Trash2Icon,
} from 'lucide-react'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select'
import { EditorMode } from './editor-context'
import { ALERT_TITLES } from '../alerts'
import { assignHeadingIds } from '../heading-slugs'

export type AlertKind = keyof typeof ALERT_TITLES

const ALERT_KINDS = ['note', 'tip', 'important', 'warning', 'caution'] as const

const ALERT_ICONS: Record<AlertKind, typeof InfoIcon> = {
  note: InfoIcon,
  tip: LightbulbIcon,
  important: MessageSquareWarningIcon,
  warning: AlertTriangleIcon,
  caution: OctagonAlertIcon,
}

function GithubAlertNodeView({ node, updateAttributes, deleteNode, getPos, editor }: NodeViewProps) {
  const editable = useContext(EditorMode)
  const rawType = String(node.attrs.alertType ?? 'note').toLowerCase()
  const alertType: AlertKind = (ALERT_KINDS as readonly string[]).includes(rawType) ? (rawType as AlertKind) : 'note'
  const Icon = ALERT_ICONS[alertType]

  function handleUnwrap() {
    const pos = typeof getPos === 'function' ? getPos() : undefined
    if (typeof pos !== 'number') return
    const { state, view } = editor
    const target = state.doc.nodeAt(pos)
    if (!target || target.type.name !== 'githubAlert') return
    const tr = state.tr.replaceWith(pos, pos + target.nodeSize, target.content)
    view.dispatch(tr.scrollIntoView())
    view.focus()
  }

  return (
    <NodeViewWrapper
      role="note"
      className={`markdown-alert markdown-alert-${alertType}`}
    >
      <div contentEditable={false} className="markdown-alert-title relative select-none">
        <div className="relative flex h-5 items-center gap-1.5">
          <Icon className="size-4 shrink-0" aria-hidden="true" />
          <span>{ALERT_TITLES[alertType]}</span>
          {editable && (
            <Select
              value={alertType}
              onValueChange={nextValue => updateAttributes({ alertType: nextValue })}
            >
              <SelectTrigger
                size="sm"
                aria-label="Alert type"
                className="absolute left-0 w-[calc(100%+1.25rem)] justify-end border-0 bg-transparent p-0 shadow-none focus-visible:ring-1 data-[size=sm]:h-full dark:bg-transparent"
              />
              <SelectContent>
                {ALERT_KINDS.map(kind => (
                  <SelectItem key={kind} value={kind}>
                    {ALERT_TITLES[kind]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        {editable && (
          <div className="absolute right-0 flex h-5 items-center gap-0.5">
            <button
              type="button"
              aria-label="Turn callout into paragraph"
              title="Turn into paragraph"
              onClick={handleUnwrap}
              className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <CornerUpLeftIcon className="size-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Delete callout"
              title="Delete callout"
              onClick={() => deleteNode()}
              className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <Trash2Icon className="size-3" aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <NodeViewContent className="[&_p:first-child]:mt-0 [&_p:last-child]:mb-0" />
    </NodeViewWrapper>
  )
}

/**
 * GitHub 风格提示卡片（`> [!NOTE]` 等），直接对齐 `prose.css` 中的 `.markdown-alert` 样式，
 * 并保持 Markdown 源码双向精确转换。
 */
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

  addNodeView() {
    return ReactNodeViewRenderer(GithubAlertNodeView)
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

function computeFootnoteOrderMap(doc: Parameters<typeof DecorationSet.create>[0]): Map<string, number> {
  const order = new Map<string, number>()
  let next = 1
  doc.descendants(node => {
    if (node.type.name === 'footnoteRef') {
      const id = String(node.attrs.identifier ?? '1')
      if (!order.has(id)) {
        order.set(id, next)
        next += 1
      }
    }
    return undefined
  })
  doc.descendants(node => {
    if (node.type.name === 'footnoteDefinition') {
      const id = String(node.attrs.identifier ?? '1')
      if (!order.has(id)) {
        order.set(id, next)
        next += 1
      }
    }
    return undefined
  })
  return order
}

function useFootnoteNumber(editor: NodeViewProps['editor'], identifier: string): number {
  const [num, setNum] = useState(() => computeFootnoteOrderMap(editor.state.doc).get(identifier) ?? 1)
  useEffect(() => {
    const sync = () => {
      const resolved = computeFootnoteOrderMap(editor.state.doc).get(identifier) ?? 1
      setNum(prev => (prev === resolved ? prev : resolved))
    }
    sync()
    editor.on('update', sync)
    return () => {
      editor.off('update', sync)
    }
  }, [editor, identifier])
  return num
}

export type FootnoteRefEditHandler = (target: {
  pos: number
  identifier: string
  anchor: HTMLElement
}) => void

function FootnoteRefNodeView({ node, getPos, editor, extension }: NodeViewProps) {
  const identifier = String(node.attrs.identifier ?? '1')
  const number = useFootnoteNumber(editor, identifier)
  const onEdit = (extension.options as { onEdit?: FootnoteRefEditHandler }).onEdit

  return (
    <NodeViewWrapper
      as="sup"
      data-footnote-ref=""
      data-identifier={identifier}
      className="inline"
    >
      <button
        type="button"
        contentEditable={false}
        aria-label={`Footnote ${number} (${identifier})`}
        title={`[^${identifier}]`}
        onClick={event => {
          if (!editor.isEditable) return
          event.preventDefault()
          event.stopPropagation()
          const pos = typeof getPos === 'function' ? getPos() : undefined
          if (typeof pos === 'number') {
            onEdit?.({ pos, identifier, anchor: event.currentTarget })
          }
        }}
      >
        [{number}]
      </button>
    </NodeViewWrapper>
  )
}

/**
 * 行内注脚引用 `[^id]`：与公开阅读态共用紧凑固定占位 `[1]` 上标样式，编辑态点击弹出贴身浮层。
 */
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

  addNodeView() {
    return ReactNodeViewRenderer(FootnoteRefNodeView, { as: 'span', className: 'inline' })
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

function FootnoteDefinitionNodeView({ node, updateAttributes, deleteNode, editor }: NodeViewProps) {
  const editable = useContext(EditorMode)
  const identifier = String(node.attrs.identifier ?? '1')
  const number = useFootnoteNumber(editor, identifier)

  return (
    <NodeViewWrapper
      data-footnote-definition=""
      data-identifier={identifier}
      className="group/fn relative flex items-start gap-2 text-muted-foreground"
    >
      <span
        contentEditable={false}
        className="w-5 shrink-0 select-none text-right font-normal tabular-nums text-muted-foreground"
      >
        {number}.
      </span>
      <NodeViewContent className="min-w-0 flex-1 [&_p]:my-0" />
      {editable && (
        <span
          contentEditable={false}
          className="pointer-events-none absolute right-0 bottom-full z-10 inline-flex items-center gap-1 rounded-md bg-popover text-popover-foreground opacity-0 shadow-sm transition-opacity focus-within:pointer-events-auto focus-within:opacity-100 group-hover/fn:pointer-events-auto group-hover/fn:opacity-100"
        >
          <span className="inline-flex items-center font-mono text-xs text-muted-foreground/80">
            [^
            <input
              type="text"
              aria-label="Footnote identifier"
              value={identifier}
              onChange={event => updateAttributes({ identifier: event.target.value.replace(/[^a-zA-Z0-9_-]/g, '') || '1' })}
              className="w-10 bg-transparent text-center font-mono text-xs text-foreground outline-none focus-visible:underline"
            />
            ]
          </span>
          <button
            type="button"
            aria-label="Delete footnote"
            title="Delete footnote"
            onClick={() => deleteNode()}
            className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <Trash2Icon className="size-3" aria-hidden="true" />
          </button>
        </span>
      )}
    </NodeViewWrapper>
  )
}

/**
 * 文末注脚定义块 `[^id]: 说明正文`。
 */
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

  addNodeView() {
    return ReactNodeViewRenderer(FootnoteDefinitionNodeView)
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

export const imageAnchorPluginKey = new PluginKey<Map<string, number>>('imageAnchorTracking')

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

/**
 * 带 ProseMirror 异步位置锚点的图片扩展：支持先准备插入位，上传期间用户自由打字，完成后自动插入移动后的真实光标位置。
 * 同时限制仅允许本站 `/media/*` 与 `http(s)` 图片地址，拦截相对路径与 `javascript:` 等不安全协议，并触发显式提示回调。
 */
export const AnchoredImage = Image.extend<AnchoredImageOptions>({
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

  addProseMirrorPlugins() {
    const parentPlugins = this.parent?.() ?? []
    const anchorPlugin = new Plugin<Map<string, number>>({
      key: imageAnchorPluginKey,
      state: {
        init: () => new Map(),
        apply: (tr, prev) => {
          const action = tr.getMeta(imageAnchorPluginKey) as
            | { type: 'set'; key: string; pos: number }
            | { type: 'delete'; key: string }
            | { type: 'clear' }
            | undefined
          if (action?.type === 'clear') return new Map()
          const next = new Map<string, number>()
          for (const [key, pos] of prev) {
            next.set(key, tr.mapping.map(pos))
          }
          if (action?.type === 'set') next.set(action.key, action.pos)
          if (action?.type === 'delete') next.delete(action.key)
          return next
        },
      },
      props: {
        decorations(state) {
          const map = imageAnchorPluginKey.getState(state)
          if (!map || map.size === 0) return DecorationSet.empty
          const decos: Decoration[] = []
          for (const pos of map.values()) {
            decos.push(Decoration.widget(pos, () => {
              const marker = document.createElement('span')
              marker.className = 'inline-block h-3 w-0.5 animate-pulse bg-foreground/60 align-middle'
              marker.setAttribute('aria-hidden', 'true')
              return marker
            }))
          }
          return DecorationSet.create(state.doc, decos)
        },
      },
    })
    return [...parentPlugins, anchorPlugin]
  },
}).configure({
  inline: true,
  allowBase64: false,
  HTMLAttributes: {
    class: 'my-4 max-h-96 max-w-full rounded-lg border border-border bg-muted object-contain',
  },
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

const headingAnchorIdsPluginKey = new PluginKey<DecorationSet>('headingAnchorIds')

function buildHeadingAnchorDecorations(doc: Parameters<typeof DecorationSet.create>[0]): DecorationSet {
  const entries: Array<{ pos: number; nodeSize: number; depth: 2 | 3; text: string }> = []
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') {
      const level = node.attrs.level
      if (level === 2 || level === 3) {
        const text = node.textContent.trim()
        if (text) {
          entries.push({ pos, nodeSize: node.nodeSize, depth: level, text })
        }
      }
      return false
    }
    return undefined
  })

  if (entries.length === 0) return DecorationSet.empty

  const ids = assignHeadingIds(entries)
  const decorations: Decoration[] = []
  entries.forEach((entry, index) => {
    const id = ids[index]
    if (id) {
      decorations.push(Decoration.node(entry.pos, entry.pos + entry.nodeSize, { id }))
    }
  })

  return decorations.length > 0 ? DecorationSet.create(doc, decorations) : DecorationSet.empty
}

/**
 * 为 Tiptap 编辑态中的 h2/h3 标题节点实时挂载与 `rehype-slug` 一致的 DOM id，
 * 使编辑模式下的目录跳转、滚动高亮与吸顶章节栏保持一致（不污染 Markdown 源码）。
 */
export const HeadingAnchorIds = Extension.create({
  name: 'headingAnchorIds',

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: headingAnchorIdsPluginKey,
        state: {
          init: (_config, state) => buildHeadingAnchorDecorations(state.doc),
          apply: (tr, prev) => (tr.docChanged ? buildHeadingAnchorDecorations(tr.doc) : prev),
        },
        props: {
          decorations(state) {
            return headingAnchorIdsPluginKey.getState(state) ?? DecorationSet.empty
          },
        },
      }),
    ]
  },
})
