'use client'

import { isValidElement, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { CodeBlock } from './code-block'
import { MermaidBlock } from './mermaid-block'

type MarkdownPreProps = ComponentPropsWithoutRef<'pre'> & {
  'data-language'?: string
  'data-title'?: string
  node?: unknown
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

export function MarkdownPre({ node: _node, ...props }: MarkdownPreProps) {
  void _node
  if (props['data-language']?.trim().toLowerCase() !== 'mermaid') {
    return <CodeBlock {...props} />
  }

  const source = textOf(props.children).trim()
  if (!source) {
    return <CodeBlock {...props} />
  }

  const title = props['data-title']?.trim() || undefined
  return <MermaidBlock source={source} title={title} />
}
