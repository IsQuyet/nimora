'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import { useTheme } from 'next-themes'

type MermaidDiagramProps = {
  source: string
  /** 图尚未渲染、渲染失败或没有 JavaScript 时显示的内容，通常是源码代码块。 */
  fallback: ReactNode
}

type RenderResult = { key: string; svg?: string }

let mermaidRenderCounter = 0
let mermaidRenderQueue: Promise<unknown> = Promise.resolve()

function enqueueMermaidRender<T>(task: () => Promise<T>): Promise<T> {
  const next = mermaidRenderQueue.then(task, task)
  mermaidRenderQueue = next.catch(() => {})
  return next
}

/**
 * Mermaid 图表：服务端先输出源码代码块，浏览器里再按需加载 mermaid 把它替换为 SVG。
 * 通过模块级串行队列与单调递增 renderId 避免全局单例主题覆盖与 DOM ID 竞态冲突。
 */
export function MermaidDiagram({ source, fallback }: MermaidDiagramProps) {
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
          theme,
          fontFamily: 'inherit',
        })
        const { svg } = await mermaid.render(renderId, source)
        if (!cancelled) setResult({ key, svg })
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

  if (current?.svg) {
    return (
      <figure
        role="img"
        aria-label="Mermaid diagram"
        className="not-prose my-5 overflow-x-auto rounded-lg border bg-background p-4 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
        dangerouslySetInnerHTML={{ __html: current.svg }}
      />
    )
  }

  if (current) {
    return (
      <>
        {fallback}
        <p className="not-prose -mt-3 mb-5 text-xs text-muted-foreground">
          Diagram could not be rendered. Showing the source instead.
        </p>
      </>
    )
  }

  return <>{fallback}</>
}
