import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mermaid = vi.hoisted(() => ({ initialize: vi.fn(), render: vi.fn() }))
const theme = vi.hoisted(() => ({ resolvedTheme: 'light' as string | undefined }))

vi.mock('mermaid', () => ({ default: mermaid }))
vi.mock('next-themes', () => ({ useTheme: () => theme }))
vi.mock('server-only', () => ({}))
import { hashMermaidSource } from '../mermaid-static'
import { MarkdownContent } from '../server/content'
import { MermaidDiagram } from './mermaid-diagram'

const diagramSource = 'graph TD\n  A-->B'
const diagramMarkdown = `\`\`\`mermaid\n${diagramSource}\n\`\`\``

describe('Mermaid 图表渲染', () => {
  beforeEach(() => {
    mermaid.initialize.mockReset()
    mermaid.render.mockReset()
    theme.resolvedTheme = 'light'
  })

  it('公开阅读页在有预渲染 SVG 缓存时通过无脚本 img 沙箱直接输出亮/暗静态图，绝不触发客户端 mermaid 运行时', async () => {
    const hash = hashMermaidSource(diagramSource)
    const { container } = render(
      await MarkdownContent({
        source: diagramMarkdown,
        mermaidSvgs: {
          [hash]: {
            light: '<svg xmlns="http://www.w3.org/2000/svg" data-theme="light"></svg>',
            dark: '<svg xmlns="http://www.w3.org/2000/svg" data-theme="dark"></svg>',
          },
        },
      }),
    )

    const imgs = screen.getAllByRole('img', { name: 'Mermaid diagram' })
    expect(imgs).toHaveLength(2)
    expect(imgs[0]?.getAttribute('src')).toContain('data:image/svg+xml;charset=utf-8,')
    expect(imgs[0]?.getAttribute('src')).toContain('light')
    expect(imgs[1]?.getAttribute('src')).toContain('dark')
    expect(container.querySelector('pre')).toBeNull()
    expect(container.querySelector('svg')).toBeNull()
    expect(mermaid.render).not.toHaveBeenCalled()
  })

  it('公开阅读页在无预渲染缓存时（如 Seed 或 CLI 导入）按需懒加载客户端安全沙箱渲染兜底', async () => {
    mermaid.render.mockResolvedValue({ svg: '<svg data-theme="fallback-diagram"></svg>' })
    const { container } = render(await MarkdownContent({ source: `前文\n\n${diagramMarkdown}\n\n后文 **加粗**` }))

    expect(container.querySelector('strong')?.textContent).toBe('加粗')
    await waitFor(() => {
      const img = screen.getByRole('img', { name: 'Mermaid diagram' })
      expect(img.getAttribute('src')).toContain('data:image/svg+xml;charset=utf-8,')
      expect(img.getAttribute('src')).toContain('fallback-diagram')
    })
    expect(mermaid.render).toHaveBeenCalledTimes(1)
  })

  it('其他语言的代码块与空 mermaid 围栏保持普通代码块', async () => {
    const { container } = render(await MarkdownContent({ source: '```js\nconst a = 1\n```\n\n```mermaid\n\n```' }))
    expect(mermaid.render).not.toHaveBeenCalled()
    expect(container.querySelectorAll('pre').length).toBe(2)
  })

  it('编辑器内 MermaidDiagram 组件按严格安全级别与主题动态预览并在语法错误时回退源码', async () => {
    mermaid.render.mockResolvedValue({ svg: '<svg data-theme="editor-diagram"></svg>' })
    theme.resolvedTheme = 'dark'

    const { rerender } = render(
      <MermaidDiagram source={diagramSource} fallback={<pre><code>{diagramSource}</code></pre>} />,
    )

    await waitFor(() => {
      const img = screen.getByRole('img', { name: 'Mermaid diagram' })
      expect(img.getAttribute('src')).toContain('editor-diagram')
    })
    expect(mermaid.initialize).toHaveBeenCalledWith(expect.objectContaining({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      htmlLabels: false,
      theme: 'dark',
    }))

    mermaid.render.mockRejectedValueOnce(new Error('Parse error'))
    rerender(<MermaidDiagram source="invalid -->" fallback={<pre><code>invalid --&gt;</code></pre>} />)
    await waitFor(() => expect(screen.getByText(/Diagram could not be rendered/)).toBeDefined())
  })
})
