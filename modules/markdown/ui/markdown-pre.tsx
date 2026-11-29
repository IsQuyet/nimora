'use client'

import { isValidElement, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { CodeBlock } from './code-block'
import { MermaidDiagram } from './mermaid-diagram'

type MarkdownPreProps = ComponentPropsWithoutRef<'pre'> & {
  'data-language'?: string
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

/** 正文里 `<pre>` 的统一入口：`mermaid` 围栏渲染为图表，其他围栏仍是带复制按钮的代码块。 */
export function MarkdownPre(props: MarkdownPreProps) {
  const block = <CodeBlock {...props} />
  if (props['data-language']?.trim().toLowerCase() !== 'mermaid') return block

  const source = textOf(props.children).trim()
  if (!source) return block
  return <MermaidDiagram source={source} fallback={block} />
}
