import { createElement, type ComponentPropsWithoutRef } from 'react'
import { defaultUrlTransform, type Options } from 'react-markdown'
import { visit } from 'unist-util-visit'
import { markdownRemarkPlugins, markdownRehypeOptions } from './syntax'
import rehypePrettyCode, { type Options as PrettyCodeOptions } from 'rehype-pretty-code'
import rehypeKatex, { type Options as KatexOptions } from 'rehype-katex'
import rehypeSlug from 'rehype-slug'
import rehypeAutolinkHeadings, { type Options as HeadingLinkOptions } from 'rehype-autolink-headings'
import { getMarkdownHighlighter, MARKDOWN_CODE_THEME } from './highlighter'
import type { MermaidSvgMap } from './mermaid-static'
import { MarkdownPre } from './ui/markdown-pre'
import { MarkdownTable } from './ui/markdown-table'
import 'katex/dist/katex.min.css'

// 公式语法错误由 rehype-katex 捕获，只在该公式处显示错误信息，不会让整篇文章渲染失败；
// strict 设为 ignore，公式里写中文等非 ASCII 字符时不输出警告。
const katexOptions = { strict: 'ignore' } satisfies KatexOptions

const prettyCodeOptions = {
  defaultLang: { block: 'plaintext' },
  theme: MARKDOWN_CODE_THEME,
  keepBackground: false,
  bypassInlineCode: true,
  grid: false,
  getHighlighter: getMarkdownHighlighter,
} satisfies PrettyCodeOptions

type HastLikeNode = {
  type: string
  tagName?: string
  value?: string
  properties?: Record<string, unknown>
  children?: HastLikeNode[]
}

function extractHastText(node: HastLikeNode): string {
  if (node.type === 'text') return node.value ?? ''
  if (!Array.isArray(node.children)) return ''
  return node.children.map(extractHastText).join('')
}

/**
 * 服务端 HAST 后处理：
 * 1. 将 rehype-pretty-code 解析出的 `title="..."`（<figcaption data-rehype-pretty-code-title>）
 *    收口到 `<pre data-title="...">` 并移除重复的外部 figcaption，交由全站统一 CodeBlock 顶栏展示；
 * 2. 对 `mermaid` 代码块在服务端直接提取源码挂到 `data-mermaid-source` 字符串属性上，
 *    避免 React 19 RSC Flight 将较大高亮 `<code>` 子树懒序列化为 `$L`（React.lazy）后导致客户端 `textOf(children)` 读空而退回源码。
 */
function hasPrettyCodeProp(props: Record<string, unknown> | undefined, kebab: string, camel: string): boolean {
  return Boolean(props && (kebab in props || camel in props))
}

function readPreLanguage(props: Record<string, unknown> | undefined): string {
  const raw = props?.['data-language'] ?? props?.dataLanguage
  return typeof raw === 'string' ? raw.trim().toLowerCase() : ''
}

function attachMermaidSource(pre: HastLikeNode) {
  if (readPreLanguage(pre.properties) !== 'mermaid') return
  const source = extractHastText(pre).trim()
  if (source) {
    pre.properties = { ...pre.properties, 'data-mermaid-source': source }
  }
}

function rehypeLiftPrettyCodeTitle() {
  return (tree: HastLikeNode) => {
    visit(tree, 'element', (node: HastLikeNode, index, parent: HastLikeNode | undefined) => {
      if (node.tagName === 'pre') {
        attachMermaidSource(node)
        return
      }
      if (
        node.tagName !== 'figure' ||
        !hasPrettyCodeProp(node.properties, 'data-rehype-pretty-code-figure', 'dataRehypePrettyCodeFigure') ||
        !Array.isArray(node.children)
      ) {
        return
      }
      const figcaption = node.children.find(
        child =>
          child.type === 'element' &&
          child.tagName === 'figcaption' &&
          hasPrettyCodeProp(child.properties, 'data-rehype-pretty-code-title', 'dataRehypePrettyCodeTitle'),
      )
      const pre = node.children.find(child => child.type === 'element' && child.tagName === 'pre')
      if (!pre) return
      if (figcaption) {
        const title = extractHastText(figcaption).trim()
        if (title) {
          pre.properties = { ...pre.properties, 'data-title': title }
        }
      }
      attachMermaidSource(pre)
      if (parent && Array.isArray(parent.children) && typeof index === 'number') {
        parent.children[index] = pre
      }
    })
  }
}

const headingLinkOptions = {
  behavior: 'append',
  test: heading => heading.position !== undefined,
  content: { type: 'text', value: '#' },
  properties: {
    className: ['markdown-heading-anchor', 'not-prose'],
    ariaLabel: 'Link to this section',
  },
} satisfies HeadingLinkOptions

type MarkdownRenderOptions = Pick<
  Options,
  'remarkPlugins' | 'remarkRehypeOptions' | 'rehypePlugins' | 'skipHtml' | 'urlTransform' | 'components'
>

const sharedPlugins = {
  remarkPlugins: markdownRemarkPlugins,
  remarkRehypeOptions: markdownRehypeOptions,
  rehypePlugins: [
    // 先处理公式，避免独立成块的公式被当作代码块高亮。
    [rehypeKatex, katexOptions],
    [rehypePrettyCode, prettyCodeOptions],
    rehypeLiftPrettyCodeTitle,
    rehypeSlug,
    [rehypeAutolinkHeadings, headingLinkOptions],
  ],
  skipHtml: true,
  urlTransform: defaultUrlTransform,
} satisfies Omit<MarkdownRenderOptions, 'components'>

type MarkdownPreAdapterProps = ComponentPropsWithoutRef<'pre'> & {
  'data-language'?: string
  'data-title'?: string
  'data-mermaid-source'?: string
  node?: unknown
}

type MarkdownTableAdapterProps = ComponentPropsWithoutRef<'table'> & {
  node?: unknown
}

/**
 * 服务端组件适配层：在跨越 Server → Client RSC 边界之前就地剥离 `react-markdown`
 * 注入的整棵 `node`（HAST AST）以及非空 Mermaid 块用不到的高亮 `children` 子树，
 * 避免无用 AST JSON 与高亮 span 被序列化进 HTML 的 RSC Flight 载荷。
 */
function createPreAdapter(mermaidSvgs?: MermaidSvgMap) {
  return function MarkdownPreAdapter({ node: _node, children, ...props }: MarkdownPreAdapterProps) {
    void _node
    const isNonEmptyMermaid =
      props['data-language']?.trim().toLowerCase() === 'mermaid' &&
      Boolean(props['data-mermaid-source']?.trim())
    return createElement(
      MarkdownPre,
      mermaidSvgs ? { ...props, mermaidSvgs } : props,
      isNonEmptyMermaid ? null : children,
    )
  }
}

function MarkdownTableAdapter({ node: _node, ...props }: MarkdownTableAdapterProps) {
  void _node
  return createElement(MarkdownTable, props)
}

export const markdownRenderOptions: MarkdownRenderOptions = {
  ...sharedPlugins,
  components: {
    pre: createPreAdapter(),
    table: MarkdownTableAdapter,
  },
}

/** 构造携带预渲染 Mermaid SVG 映射的渲染选项，使公开阅读页零 Mermaid 运行时且零 CLS。 */
export function createMarkdownRenderOptions(mermaidSvgs?: MermaidSvgMap): MarkdownRenderOptions {
  if (!mermaidSvgs || Object.keys(mermaidSvgs).length === 0) {
    return markdownRenderOptions
  }
  return {
    ...sharedPlugins,
    components: {
      pre: createPreAdapter(mermaidSvgs),
      table: MarkdownTableAdapter,
    },
  }
}
