'use client'

import {
  extractMermaidBlocks,
  hashMermaidSource,
  sanitizeMermaidSvg,
  type MermaidSvgMap,
} from '../mermaid-static'

let prerenderCounter = 0

/**
 * 在作者浏览器端预渲染正文中全部 Mermaid 代码块的亮/暗双版静态 SVG。
 * 仅在后台保存/发布时按需动态导入 `mermaid`，普通阅读页零运行时、零 CLS。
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
        if (light && dark) {
          results[hash] = { light, dark }
        }
      } catch {
        // 单个语法有误的图表跳过预渲染，阅读页自动回退为高亮源码块，不阻断文章保存。
      }
    }

    return results
  } catch {
    return {}
  }
}
