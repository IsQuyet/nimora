'use client'

import dynamic from 'next/dynamic'
import { hashMermaidSource, toMermaidSvgDataUri, type MermaidSvgMap } from '../mermaid-static'
import { CodeBlockFrame } from './code-block'

const LazyMermaidDiagram = dynamic(
  () => import('./mermaid-diagram').then(module => module.MermaidDiagram),
  { ssr: false },
)

type MermaidBlockProps = {
  source: string
  title?: string
  mermaidSvgs?: MermaidSvgMap
}

/** 静态阅读和编辑器节点共用展示；交互状态不参与缓存选择与图表渲染。 */
export function MermaidBlock({ source, title, mermaidSvgs }: MermaidBlockProps) {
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
