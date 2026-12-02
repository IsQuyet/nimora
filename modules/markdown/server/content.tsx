import 'server-only'
import type { ReactElement } from 'react'
import { MarkdownAsync } from 'react-markdown'
import type { MermaidSvgMap } from '../mermaid-static'
import { createMarkdownRenderOptions } from '../render-options'

type MarkdownContentProps = {
  source: string
  mermaidSvgs?: MermaidSvgMap
}

/** 渲染结果占用的内存与正文长度成正比，按已保留正文的总字符数设上限。 */
export const MAX_CACHED_CHARACTERS = 256 * 1024

const rendered = new Map<string, { weight: number; element: Promise<ReactElement> }>()
let cachedCharacters = 0

function cacheKeyOf(source: string, mermaidSvgs?: MermaidSvgMap): string {
  if (!mermaidSvgs) return source
  const keys = Object.keys(mermaidSvgs).sort()
  if (keys.length === 0) return source
  const svgSignature = keys
    .map(key => `${key}:${mermaidSvgs[key].light.length}:${mermaidSvgs[key].dark.length}`)
    .join(',')
  return `${source}\0mermaid:${svgSignature}`
}

function forget(key: string, element: Promise<ReactElement>) {
  const entry = rendered.get(key)
  if (!entry || entry.element !== element) return
  rendered.delete(key)
  cachedCharacters -= entry.weight
}

/** 渲染结果由正文与预渲染 Mermaid SVG 集合共同决定，相同输入复用同一次解析与高亮结果。 */
export function renderMarkdown(source: string, mermaidSvgs?: MermaidSvgMap): Promise<ReactElement> {
  const key = cacheKeyOf(source, mermaidSvgs)
  const cached = rendered.get(key)
  if (cached) {
    // Map 按插入顺序迭代，重新插入后它最晚被淘汰。
    rendered.delete(key)
    rendered.set(key, cached)
    return cached.element
  }

  const options = createMarkdownRenderOptions(mermaidSvgs)
  const result = MarkdownAsync({ ...options, children: source })
  if (source.length > MAX_CACHED_CHARACTERS) return result

  rendered.set(key, { weight: source.length, element: result })
  cachedCharacters += source.length
  // 渲染失败的结果不保留，下次重新渲染。
  result.catch(() => forget(key, result))
  for (const [oldestKey, oldestEntry] of rendered) {
    if (cachedCharacters <= MAX_CACHED_CHARACTERS) break
    forget(oldestKey, oldestEntry.element)
  }
  return result
}

export async function MarkdownContent({ source, mermaidSvgs }: MarkdownContentProps) {
  return renderMarkdown(source, mermaidSvgs)
}
