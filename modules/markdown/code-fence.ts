import { Node, type JSONContent } from '@tiptap/core'
import CodeBlock from '@tiptap/extension-code-block'

export function splitCodeFenceInfo(raw: unknown) {
  const match = typeof raw === 'string' ? /^(\S+)(?:\s+([\s\S]+))?$/.exec(raw.trim()) : null
  return { language: match?.[1] ?? null, meta: match?.[2] ?? '' }
}

export function fenceTitle(meta: string) {
  return /(?:^|\s)title=(?:"([^"]*)"|'([^']*)')/.exec(meta)?.slice(1).find(Boolean)
}

function serializeFence(language: string, meta: string, source: string) {
  const info = [language.trim(), meta.trim()].filter(Boolean).join(' ')
  const marker = info.includes('`') ? '~' : '`'
  const runs = source.match(marker === '`' ? /`{3,}/g : /~{3,}/g) ?? []
  const fence = marker.repeat(runs.reduce((length, run) => Math.max(length, run.length + 1), 3))
  return `${fence}${info}\n${source}\n${fence}`
}

/** 解析、插入和修改围栏共用同一条规则。图表是一个整体，正文光标不能进入其源码。 */
export function fenceNode(language: string | null, meta: string, source: string): JSONContent {
  if (language?.toLowerCase() === 'mermaid' && source.trim()) {
    return { type: 'mermaid', attrs: { source, meta } }
  }
  return {
    type: 'codeBlock', attrs: { language, meta },
    content: source ? [{ type: 'text', text: source }] : [],
  }
}

export const Mermaid = Node.create({
  name: 'mermaid',
  group: 'block',
  atom: true,
  addAttributes() {
    return { source: { default: '' }, meta: { default: '' } }
  },
  renderText({ node }) {
    return serializeFence('mermaid', node.attrs.meta, node.attrs.source)
  },
  renderHTML({ node }) {
    return ['pre', { 'data-meta': node.attrs.meta }, ['code', { class: 'language-mermaid' }, node.attrs.source]]
  },
  renderMarkdown(node) {
    return serializeFence('mermaid', node.attrs?.meta ?? '', node.attrs?.source ?? '')
  },
})

export const MarkdownCodeBlock = CodeBlock.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      meta: {
        default: '',
        parseHTML: element => element.getAttribute('data-meta') ?? '',
        renderHTML: attributes => (attributes.meta ? { 'data-meta': String(attributes.meta) } : {}),
      },
    }
  },
  parseMarkdown(token) {
    const { language, meta } = splitCodeFenceInfo(token.lang)
    return fenceNode(language, meta, token.text ?? '')
  },
  renderMarkdown(node, helpers) {
    return serializeFence(node.attrs?.language ?? '', node.attrs?.meta ?? '', helpers.renderChildren(node.content ?? [], ''))
  },
})
