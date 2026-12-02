import { createElement, type ComponentPropsWithoutRef } from 'react'
import { defaultUrlTransform, type Options } from 'react-markdown'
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
  filterMetaString: () => '',
  grid: false,
  getHighlighter: getMarkdownHighlighter,
} satisfies PrettyCodeOptions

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
    rehypeSlug,
    [rehypeAutolinkHeadings, headingLinkOptions],
  ],
  skipHtml: true,
  urlTransform: defaultUrlTransform,
} satisfies Omit<MarkdownRenderOptions, 'components'>

export const markdownRenderOptions: MarkdownRenderOptions = {
  ...sharedPlugins,
  components: {
    pre: MarkdownPre,
    table: MarkdownTable,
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
      pre: (props: ComponentPropsWithoutRef<'pre'> & { 'data-language'?: string }) =>
        createElement(MarkdownPre, { ...props, mermaidSvgs }),
      table: MarkdownTable,
    },
  }
}
