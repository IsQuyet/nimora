'use client'

import { isValidElement, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import dynamic from 'next/dynamic'
import { hashMermaidSource, toMermaidSvgDataUri, type MermaidSvgMap } from '../mermaid-static'
import { CodeBlock } from './code-block'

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
  const block = <CodeBlock {...props} />
  if (props['data-language']?.trim().toLowerCase() !== 'mermaid') return block

  const source = (dataMermaidSource ?? textOf(props.children)).trim()
  if (!source) return block

  const title = props['data-title']?.trim() || undefined
  const label = title || 'Mermaid diagram'

  const pair = mermaidSvgs?.[hashMermaidSource(source)]
  if (!pair) {
    return <LazyMermaidDiagram source={source} title={title} fallback={block} />
  }

  return (
    <figure
      aria-label={label}
      className="not-prose my-5 overflow-x-auto rounded-lg border bg-background p-4"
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
      {title && (
        <figcaption className="mt-3 text-center text-xs text-muted-foreground">
          {title}
        </figcaption>
      )}
    </figure>
  )
}
