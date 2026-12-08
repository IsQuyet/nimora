'use client'

import { memo, useMemo } from 'react'
import { MarkdownHooks } from 'react-markdown'
import type { MermaidSvgMap } from '../mermaid-static'
import { createMarkdownRenderOptions } from '../render-options'

type MarkdownPreviewProps = {
  source: string
  mermaidSvgs?: MermaidSvgMap
}

// 正文与 Mermaid 静态缓存不变时跳过整棵预览树重建，与服务端公开页共享同一套渲染流水线。
export const MarkdownPreview = memo(function MarkdownPreview({ source, mermaidSvgs }: MarkdownPreviewProps) {
  const options = useMemo(() => createMarkdownRenderOptions(mermaidSvgs), [mermaidSvgs])
  return (
    <MarkdownHooks
      {...options}
      fallback={<p role="status">Rendering preview…</p>}
    >
      {source}
    </MarkdownHooks>
  )
})
