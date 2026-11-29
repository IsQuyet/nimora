import { defaultUrlTransform, type Options } from 'react-markdown'
import { markdownRemarkPlugins, markdownRehypeOptions } from './syntax'
import rehypePrettyCode, { type Options as PrettyCodeOptions } from 'rehype-pretty-code'
import rehypeKatex, { type Options as KatexOptions } from 'rehype-katex'
import rehypeSlug from 'rehype-slug'
import rehypeAutolinkHeadings, { type Options as HeadingLinkOptions } from 'rehype-autolink-headings'
import { getMarkdownHighlighter, MARKDOWN_CODE_THEME } from './highlighter'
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

export const markdownRenderOptions = {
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
  components: {
    pre: MarkdownPre,
    table: MarkdownTable,
  },
} satisfies Pick<Options, 'remarkPlugins' | 'remarkRehypeOptions' | 'rehypePlugins' | 'skipHtml' | 'urlTransform' | 'components'>
