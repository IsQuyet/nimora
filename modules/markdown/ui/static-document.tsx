import 'katex/dist/katex.min.css'
import { createElement, type ReactNode } from 'react'
import { getSchema } from '@tiptap/core'
import { MarkdownManager } from '@tiptap/markdown'
import type { Node } from '@tiptap/pm/model'
import { renderToReactElement } from '@tiptap/static-renderer/pm/react'
import { FootnoteBody, FootnoteLink } from './footnote'
import katex from 'katex'
import { footnoteFor, documentNodes, markdownOptions } from '../document'
import { fenceTitle } from '../code-fence'
import { assignHeadingIds } from '../heading-slugs'
import { tokenizeMarkdownCode, type CodeHighlightToken } from '../highlighter'
import type { MermaidSvgMap } from '../mermaid-static'
import { AlertTitle, alertKind } from './alert-title'
import { CodeBlockFrame } from './code-block'
import { MarkdownTable } from './markdown-table'
import { MermaidBlock } from './mermaid-block'

const extensions = Object.values(documentNodes)
const schema = getSchema(extensions)
const markdown = new MarkdownManager({ extensions, markedOptions: markdownOptions })

function formula(node: Node, block: boolean) {
  const Tag = block ? 'div' : 'span'
  const options = (block ? documentNodes.blockMath : documentNodes.inlineMath).options.katexOptions
  const html = katex.renderToString(node.attrs.latex, { ...options, trust: false })
  return <Tag className="tiptap-mathematics-render" data-type={block ? 'block-math' : 'inline-math'} dangerouslySetInnerHTML={{ __html: html }} />
}

async function codeView(node: Node) {
  const code = node.textContent
  const language = node.attrs.language ?? ''
  const meta: string = node.attrs.meta
  const tokens = await tokenizeMarkdownCode(code, language)
  const ranges = /\{([\d, -]+)\}/.exec(meta)?.[1].split(',').map(range => range.split('-').map(Number)) ?? []
  const numbered = /(?:^|\s)showLineNumbers(?:\s|$)/.test(meta)
  let offset = 0
  let tokenIndex = 0
  function lineContent(line: string, index: number) {
    const end = offset + line.length
    const pieces: ReactNode[] = []
    while (tokens && tokenIndex < tokens.length && tokens[tokenIndex].start < end) {
      const token: CodeHighlightToken = tokens[tokenIndex++]
      pieces.push(code.slice(offset, token.start), <span key={token.start} style={{ color: token.color }}>{code.slice(token.start, token.end)}</span>)
      offset = token.end
    }
    pieces.push(code.slice(offset, end))
    offset = end + 1
    const highlight = ranges.some(([from, to = from]) => from <= index + 1 && index + 1 <= to)
    return <span key={index} data-line="" data-highlighted-line={highlight ? '' : undefined}>{pieces}</span>
  }
  const lines = code.split('\n').flatMap((line, i) => [i ? '\n' : '', lineContent(line, i)])
  return (
    <CodeBlockFrame language={language} title={fenceTitle(meta)} copyText={code}>
      <pre data-language={language} className="overflow-x-auto px-4 py-3 font-mono text-sm leading-6">
        <code data-line-numbers={numbered ? '' : undefined}>{lines}</code>
      </pre>
    </CodeBlockFrame>
  )
}

/** 节点映射只读已经解析的文档。异步高亮和引用编号在渲染前完成，重绘不改变锚点。 */
export async function renderStaticDocument(source: string, mermaidSvgs?: MermaidSvgMap) {
  const doc = schema.nodeFromJSON(markdown.parse(source))
  const headings: Node[] = []
  const blocks = new Map<Node, ReactNode>()
  const work: Promise<void>[] = []
  doc.descendants(node => {
    switch (node.type.name) {
      case 'codeBlock':
        work.push(codeView(node).then(view => { blocks.set(node, view) }))
        break
      case 'heading': headings.push(node); break
    }
  })
  await Promise.all(work)
  const ids = assignHeadingIds(headings.map(node => ({ depth: node.attrs.level, text: node.textContent.trim() })))
  const headingIds = new Map(headings.map((node, i) => [node, ids[i]]))
  const output = renderToReactElement({
    content: doc,
    extensions,
    options: {
      markMapping: { strike: ({ children }) => <del>{children}</del> },
      nodeMapping: {
        heading: ({ node, children }) => {
          const id = headingIds.get(node)
          return createElement(`h${node.attrs.level}`, { id }, children,
            id && <a className="markdown-heading-anchor not-prose" aria-label="Link to this section" href={`#${id}`}>#</a>)
        },
        mermaid: ({ node }) => <MermaidBlock source={node.attrs.source} title={fenceTitle(node.attrs.meta)} mermaidSvgs={mermaidSvgs} />,
        codeBlock: ({ node }) => blocks.get(node),
        table: ({ children }) => <MarkdownTable><tbody>{children}</tbody></MarkdownTable>,
        taskItem: ({ node, children }) => (
          <li data-type="taskItem"><label><input type="checkbox" checked={node.attrs.checked} readOnly disabled /></label><div>{children}</div></li>
        ),
        inlineMath: ({ node }) => formula(node, false),
        blockMath: ({ node }) => formula(node, true),
        githubAlert: ({ node, children }) => {
          const kind = alertKind(node.attrs.alertType)
          return (
            <div role="note" className={`markdown-alert markdown-alert-${kind}`}>
              <AlertTitle kind={kind} />
              {node.content.size > 2 && <div className="[&_p:first-child]:mt-0 [&_p:last-child]:mb-0">{children}</div>}
            </div>
          )
        },
        footnoteRef: ({ node }) => {
          const id = node.attrs.identifier
          const { number, references } = footnoteFor(doc, id)
          return (
            <sup data-footnote-ref="" data-identifier={id}>
              <FootnoteLink identifier={id} index={references.indexOf(node)} number={number} />
            </sup>
          )
        },
        footnoteDefinition: ({ node, children }) => {
          const id = node.attrs.identifier
          const { number, references } = footnoteFor(doc, id)
          return (
            <div className="node-footnoteDefinition">
              <FootnoteBody identifier={id} number={number} count={references.length}>{children}</FootnoteBody>
            </div>
          )
        },
      },
    },
  })
  return <>{output}</>
}
