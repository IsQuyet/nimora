'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import { useTheme } from 'next-themes'
import { sanitizeMermaidSvg, toMermaidSvgDataUri } from '../mermaid-static'

type MermaidDiagramProps = {
  source: string
  /** 可选图表标题（来自围栏 `title="..."` 元数据），用于无障碍标签；独立展示时同步渲染为图注。 */
  title?: string
  /** 是否嵌入在统一的 `CodeBlockFrame` / 编辑器代码块壳层内部。 */
  embedded?: boolean
  /** 图尚未渲染、渲染失败或没有 JavaScript 时显示的内容，通常是源码代码块。 */
  fallback: ReactNode
}

type RenderResult = { key: string; svg?: string }

let mermaidRenderCounter = 0
let mermaidRenderQueue: Promise<unknown> = Promise.resolve()

export function enqueueMermaidRender<T>(task: () => Promise<T>): Promise<T> {
  const next = mermaidRenderQueue.then(task, task)
  mermaidRenderQueue = next.catch(() => {})
  return next
}

/**
 * Mermaid 图表：服务端先输出源码代码块，浏览器里再按需加载 mermaid 把它替换为 SVG。
 * 通过模块级串行队列与单调递增 renderId 避免全局单例主题覆盖与 DOM ID 竞态冲突。
 */
export function MermaidDiagram({ source, title, embedded = false, fallback }: MermaidDiagramProps) {
  const { resolvedTheme } = useTheme()
  const theme = resolvedTheme === 'dark' ? 'dark' : 'neutral'
  const baseId = `mermaid-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const key = `${theme}\n${source}`
  const [result, setResult] = useState<RenderResult | null>(null)

  useEffect(() => {
    let cancelled = false
    const renderId = `${baseId}-${++mermaidRenderCounter}`
    void enqueueMermaidRender(async () => {
      if (cancelled) return
      try {
        const { default: mermaid } = await import('mermaid')
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          suppressErrorRendering: true,
          htmlLabels: false,
          flowchart: { htmlLabels: false },
          theme,
          fontFamily: 'inherit',
        })
        const { svg } = await mermaid.render(renderId, source)
        const clean = sanitizeMermaidSvg(svg)
        if (!cancelled) setResult(clean ? { key, svg: clean } : { key })
      } catch {
        if (!cancelled) setResult({ key })
      }
    })
    return () => {
      cancelled = true
    }
  }, [baseId, key, source, theme])

  // 源码或主题变化后，旧结果与当前内容不匹配，回到源码显示直到新结果到达。
  const current = result?.key === key ? result : null

  const cleanTitle = title?.trim() || undefined
  const label = cleanTitle || 'Mermaid diagram'

  if (current?.svg) {
    return (
      <figure
        aria-label={label}
        className={
          embedded
            ? 'overflow-x-auto rounded-b-lg border-x border-b border-border bg-background p-4 text-foreground'
            : 'not-prose my-5 overflow-x-auto rounded-lg border bg-background p-4'
        }
      >
        <img
          src={toMermaidSvgDataUri(current.svg)}
          alt={label}
          className="mx-auto h-auto max-w-full"
        />
        {!embedded && cleanTitle && (
          <figcaption className="mt-3 text-center text-xs text-muted-foreground">
            {cleanTitle}
          </figcaption>
        )}
      </figure>
    )
  }

  if (current) {
    return (
      <>
        {fallback}
        <p
          className={
            embedded
              ? 'border-t border-code-foreground/10 bg-code px-4 py-2 text-xs text-code-foreground/70'
              : 'not-prose -mt-3 mb-5 text-xs text-muted-foreground'
          }
        >
          Diagram could not be rendered. Showing the source instead.
        </p>
      </>
    )
  }

  return <>{fallback}</>
}
