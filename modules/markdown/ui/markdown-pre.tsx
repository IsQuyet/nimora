'use client'

import { isValidElement, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { hashMermaidSource, toMermaidSvgDataUri, type MermaidSvgMap } from '../mermaid-static'
import { CodeBlock, CodeBlockFrame } from './code-block'

const LazyMermaidDiagram = dynamic(
  () => import('./mermaid-diagram').then(module => module.MermaidDiagram),
  { ssr: false },
)

type MarkdownPreProps = ComponentPropsWithoutRef<'pre'> & {
  'data-language'?: string
  'data-title'?: string
  'data-mermaid-source'?: string
  node?: unknown
  mermaidSvgs?: MermaidSvgMap
}

function textOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children)
  return ''
}

/**
 * 正文里 `<pre>` 的统一入口（方案 B：静态缓存优先 + 缺缓存按需懒加载兜底）：
 * - 普通代码块与 Mermaid 图表共享同一套 `CodeBlockFrame` 语义顶栏（语言、可选标题与一键复制源码），
 *   使公开阅读态与就地编辑态在 Mermaid 区块同样保持 0px 零跳动切换；
 * - 命中 `post_mermaid_svgs` 预渲染亮/暗 SVG 缓存时，直接输出双主题 `<img>` 沙箱，绝不挂载或下载 `mermaid` 客户端分包；
 * - 仅当数据库缺失缓存（如 Seed 示例文章、导入或 AI 起草尚未进编辑器保存）时，通过 `next/dynamic` 按需在客户端安全沙箱中渲染兜底。
 */
export function MarkdownPre({
  mermaidSvgs,
  'data-mermaid-source': dataMermaidSource,
  node: _node,
  ...props
}: MarkdownPreProps) {
  void _node
  if (props['data-language']?.trim().toLowerCase() !== 'mermaid') {
    return <CodeBlock {...props} />
  }

  const source = (dataMermaidSource ?? textOf(props.children)).trim()
  if (!source) {
    return <CodeBlock {...props} />
  }

  const title = props['data-title']?.trim() || undefined
  const label = title || 'Mermaid diagram'
  const pair = mermaidSvgs?.[hashMermaidSource(source)]

  if (!pair) {
    const bareFallback = (
      <pre className="overflow-x-auto bg-code px-4 py-3 font-mono text-sm leading-6 text-code-foreground">
        <code>{source}</code>
      </pre>
    )
    return (
      <CodeBlockFrame language="mermaid" title={title} copyText={source}>
        <LazyMermaidDiagram source={source} title={title} embedded fallback={bareFallback} />
      </CodeBlockFrame>
    )
  }

  return (
    <CodeBlockFrame language="mermaid" title={title} copyText={source}>
      <figure
        aria-label={label}
        className="overflow-x-auto rounded-b-lg border-x border-b border-border bg-background p-4 text-foreground"
      >
        <img
          src={toMermaidSvgDataUri(pair.light)}
          alt={label}
          className="mx-auto h-auto max-w-full dark:hidden"
        />
        <img
          src={toMermaidSvgDataUri(pair.dark)}
          alt={label}
          className="mx-auto hidden h-auto max-w-full dark:block"
        />
      </figure>
    </CodeBlockFrame>
  )
}
