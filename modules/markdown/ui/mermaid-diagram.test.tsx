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

  it('公开阅读页在有预渲染 SVG 缓存时直接 SSR 输出亮/暗静态图，绝不触发客户端 mermaid 运行时', async () => {
    const hash = hashMermaidSource(diagramSource)
    const { container } = render(
      await MarkdownContent({
        source: diagramMarkdown,
        mermaidSvgs: {
          [hash]: {
            light: '<svg data-testid="static-light"></svg>',
            dark: '<svg data-testid="static-dark"></svg>',
          },
        },
      }),
    )

    expect(screen.getByRole('img', { name: 'Mermaid diagram' })).toBeDefined()
    expect(screen.getByTestId('static-light')).toBeDefined()
    expect(screen.getByTestId('static-dark')).toBeDefined()
    expect(container.querySelector('pre')).toBeNull()
    expect(mermaid.render).not.toHaveBeenCalled()
  })

  it('公开阅读页在无预渲染缓存时（如 CLI 导入）自动降级为高亮源码块且不加载 mermaid', async () => {
    const { container } = render(await MarkdownContent({ source: `前文\n\n${diagramMarkdown}\n\n后文 **加粗**` }))

    expect(screen.queryByRole('img', { name: 'Mermaid diagram' })).toBeNull()
    expect(container.querySelector('pre code')?.textContent?.trimEnd()).toBe(diagramSource)
    expect(container.querySelector('strong')?.textContent).toBe('加粗')
    expect(mermaid.render).not.toHaveBeenCalled()
  })

  it('其他语言的代码块与空 mermaid 围栏保持普通代码块', async () => {
    const { container } = render(await MarkdownContent({ source: '```js\nconst a = 1\n```\n\n```mermaid\n\n```' }))
    expect(mermaid.render).not.toHaveBeenCalled()
    expect(container.querySelectorAll('pre').length).toBe(2)
  })

  it('编辑器内 MermaidDiagram 组件按严格安全级别与主题动态预览并在语法错误时回退源码', async () => {
    mermaid.render.mockResolvedValue({ svg: '<svg data-testid="editor-diagram"></svg>' })
    theme.resolvedTheme = 'dark'

    const { rerender } = render(
      <MermaidDiagram source={diagramSource} fallback={<pre><code>{diagramSource}</code></pre>} />,
    )

    await waitFor(() => expect(screen.getByTestId('editor-diagram')).toBeDefined())
    expect(mermaid.initialize).toHaveBeenCalledWith(expect.objectContaining({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      theme: 'dark',
    }))

    mermaid.render.mockRejectedValueOnce(new Error('Parse error'))
    rerender(<MermaidDiagram source="invalid -->" fallback={<pre><code>invalid --&gt;</code></pre>} />)
    await waitFor(() => expect(screen.getByText(/Diagram could not be rendered/)).toBeDefined())
  })
})
