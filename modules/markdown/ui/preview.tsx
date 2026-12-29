'use client'

import { memo, useEffect, useState, type ReactElement } from 'react'
import type { MermaidSvgMap } from '../mermaid-static'
import { renderStaticDocument } from './static-document'

type MarkdownPreviewProps = {
  source: string
  mermaidSvgs?: MermaidSvgMap
}

export const MarkdownPreview = memo(function MarkdownPreview({ source, mermaidSvgs }: MarkdownPreviewProps) {
  const [result, setResult] = useState<(MarkdownPreviewProps & ({ element: ReactElement } | { error: unknown })) | null>(null)
  useEffect(() => {
    let active = true
    void renderStaticDocument(source, mermaidSvgs).then(
      element => { if (active) setResult({ source, mermaidSvgs, element }) },
      error => { if (active) setResult({ source, mermaidSvgs, error }) },
    )
    return () => { active = false }
  }, [source, mermaidSvgs])
  if (!result || result.source !== source || result.mermaidSvgs !== mermaidSvgs) return <p role="status">Rendering preview…</p>
  if ('error' in result) throw result.error
  return result.element
})
