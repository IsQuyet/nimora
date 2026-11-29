import { render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mermaid = vi.hoisted(() => ({ initialize: vi.fn(), render: vi.fn() }))
const theme = vi.hoisted(() => ({ resolvedTheme: 'light' as string | undefined }))

vi.mock('mermaid', () => ({ default: mermaid }))
vi.mock('next-themes', () => ({ useTheme: () => theme }))
vi.mock('server-only', () => ({}))
import { MarkdownContent } from '../server/content'

const diagram = '```mermaid\ngraph TD\n  A-->B\n```'

async function renderSource(source: string) {
  return render(await MarkdownContent({ source })).container
}

describe('Mermaid 图表', () => {
  beforeEach(() => {
    mermaid.initialize.mockReset()
    mermaid.render.mockReset()
    theme.resolvedTheme = 'light'
  })

  it('先显示源码，渲染完成后替换为图，并使用严格安全级别', async () => {
    mermaid.render.mockResolvedValue({ svg: '<svg data-testid="diagram"></svg>' })
    const container = await renderSource(diagram)

    expect(container.querySelector('pre code')?.textContent?.trimEnd()).toBe('graph TD\n  A-->B')

    await waitFor(() => expect(screen.getByRole('img', { name: 'Mermaid diagram' })).toBeDefined())
    expect(screen.getByTestId('diagram')).toBeDefined()
    expect(container.querySelector('pre')).toBeNull()
    expect(mermaid.render).toHaveBeenCalledWith(expect.stringMatching(/^mermaid-[A-Za-z0-9_-]+$/), 'graph TD\n  A-->B')
    expect(mermaid.initialize).toHaveBeenCalledWith(expect.objectContaining({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      theme: 'neutral',
    }))
  })

  it('语言标记不区分大小写', async () => {
    mermaid.render.mockResolvedValue({ svg: '<svg></svg>' })
    await renderSource('```Mermaid\ngraph LR\n  A-->B\n```')
    await waitFor(() => expect(screen.getByRole('img', { name: 'Mermaid diagram' })).toBeDefined())
  })

  it('深色主题使用 dark 图表主题', async () => {
    theme.resolvedTheme = 'dark'
    mermaid.render.mockResolvedValue({ svg: '<svg></svg>' })
    await renderSource(diagram)
    await waitFor(() => expect(mermaid.initialize).toHaveBeenCalledWith(expect.objectContaining({ theme: 'dark' })))
  })

  it('渲染失败时保留源码并提示，不影响其余正文', async () => {
    mermaid.render.mockRejectedValue(new Error('Parse error'))
    const container = await renderSource(`前文\n\n${diagram}\n\n后文 **加粗**`)

    await waitFor(() => expect(screen.getByText(/Diagram could not be rendered/)).toBeDefined())
    expect(screen.queryByRole('img', { name: 'Mermaid diagram' })).toBeNull()
    expect(container.querySelector('pre code')?.textContent?.trimEnd()).toBe('graph TD\n  A-->B')
    expect(container.textContent).toContain('前文')
    expect(container.querySelector('strong')?.textContent).toBe('加粗')
  })

  it('其他语言的代码块不会触发 Mermaid 渲染', async () => {
    const container = await renderSource('```js\nconst a = 1\n```')
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(mermaid.render).not.toHaveBeenCalled()
    expect(container.querySelector('pre code')?.textContent?.trimEnd()).toBe('const a = 1')
    expect(container.querySelector('button')).not.toBeNull()
  })

  it('围栏内容为空时按普通代码块显示', async () => {
    const container = await renderSource('```mermaid\n\n```')
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(mermaid.render).not.toHaveBeenCalled()
    expect(container.querySelector('pre')).not.toBeNull()
  })
})
