'use client'

import {
  extractMermaidBlocks,
  hashMermaidSource,
  sanitizeMermaidSvg,
  type MermaidSvgMap,
} from '../mermaid-static'
import { enqueueMermaidRender } from './mermaid-diagram'

let prerenderCounter = 0

/**
 * 在作者浏览器端预渲染正文中全部 Mermaid 代码块的亮/暗双版静态 SVG。
 * 与前台 `MermaidDiagram` 共用同一串行队列避免 Mermaid 全局单例主题竞态；
 * 仅在后台保存/发布或管理员浏览缺缓存文章时按需动态导入 `mermaid`。
 */
export async function prerenderMermaidBlocks(markdown: string): Promise<MermaidSvgMap> {
  const blocks = extractMermaidBlocks(markdown)
  if (blocks.length === 0) return {}

  try {
    const { default: mermaid } = await import('mermaid')
    const results: MermaidSvgMap = {}

    for (const block of blocks) {
      const hash = hashMermaidSource(block)
      try {
        const pair = await enqueueMermaidRender(async () => {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            htmlLabels: false,
            suppressErrorRendering: true,
            theme: 'neutral',
            fontFamily: 'inherit',
          })
          const lightRendered = await mermaid.render(`nim-mermaid-light-${++prerenderCounter}`, block)

          mermaid.initialize({
            startOnLoad: false,
            securityLevel: 'strict',
            htmlLabels: false,
            suppressErrorRendering: true,
            theme: 'dark',
            fontFamily: 'inherit',
          })
          const darkRendered = await mermaid.render(`nim-mermaid-dark-${++prerenderCounter}`, block)

          const light = sanitizeMermaidSvg(lightRendered.svg)
          const dark = sanitizeMermaidSvg(darkRendered.svg)
          return light && dark ? { light, dark } : null
        })
        if (pair) {
          results[hash] = pair
        }
      } catch {
        // 单个语法有误的图表跳过预渲染，不阻断文章保存或阅读。
      }
    }

    return results
  } catch {
    return {}
  }
}
