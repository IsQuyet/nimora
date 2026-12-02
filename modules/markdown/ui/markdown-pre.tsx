'use client'

import { isValidElement, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { hashMermaidSource, toMermaidSvgDataUri, type MermaidSvgMap } from '../mermaid-static'
import { CodeBlock } from './code-block'

type MarkdownPreProps = ComponentPropsWithoutRef<'pre'> & {
  'data-language'?: string
  mermaidSvgs?: MermaidSvgMap
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

/**
 * 正文里 `<pre>` 的统一入口：
 * - 若 `mermaid` 围栏已有后台预渲染的亮/暗静态 SVG，直接输出零 JS、零 CLS 静态图；
 * - 否则（如 CLI 导入或未预渲染）自动降级为带复制按钮的高亮源码块，公开阅读页永不加载 `mermaid` 运行时。
 */
export function MarkdownPre({ mermaidSvgs, ...props }: MarkdownPreProps) {
  const block = <CodeBlock {...props} />
  if (props['data-language']?.trim().toLowerCase() !== 'mermaid') return block

  const source = textOf(props.children).trim()
  if (!source || !mermaidSvgs) return block

  const pair = mermaidSvgs[hashMermaidSource(source)]
  if (!pair) return block

  return (
    <figure
      aria-label="Mermaid diagram"
      className="not-prose my-5 overflow-x-auto rounded-lg border bg-background p-4"
    >
      <img
        src={toMermaidSvgDataUri(pair.light)}
        alt="Mermaid diagram"
        className="mx-auto h-auto max-w-full dark:hidden"
      />
      <img
        src={toMermaidSvgDataUri(pair.dark)}
        alt="Mermaid diagram"
        className="mx-auto hidden h-auto max-w-full dark:block"
      />
    </figure>
  )
}
