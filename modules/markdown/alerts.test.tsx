import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('server-only', () => ({}))
import { MarkdownContent } from './server/content'

async function renderSource(source: string) {
  return render(await MarkdownContent({ source })).container
}

describe('提示块', () => {
  it.each([
    ['NOTE', 'note', 'Note'],
    ['tip', 'tip', 'Tip'],
    ['Important', 'important', 'Important'],
    ['WARNING', 'warning', 'Warning'],
    ['caution', 'caution', 'Caution'],
  ])('把 [!%s] 渲染为带类型的提示块并去掉标记文字', async (marker, type, title) => {
    const container = await renderSource(`> [!${marker}]\n> Useful info.`)
    const alert = container.querySelector(`.markdown-alert.markdown-alert-${type}`)
    expect(alert).not.toBeNull()
    expect(alert?.tagName).toBe('DIV')
    expect(alert?.getAttribute('role')).toBe('note')
    const titleEl = alert?.querySelector('.markdown-alert-title')
    expect(titleEl?.textContent).toBe(title)
    expect(titleEl?.querySelector('svg[aria-hidden="true"]')).not.toBeNull()
    expect(alert?.textContent).toContain('Useful info.')
    expect(container.textContent).not.toContain('[!')
    expect(container.querySelector('blockquote')).toBeNull()
  })

  it('保留提示块内的多段落、行内格式、列表与代码块', async () => {
    const container = await renderSource(
      '> [!TIP]\n> First **bold** paragraph.\n>\n> - item one\n> - item two\n>\n> ```js\n> const a = 1\n> ```',
    )
    const alert = container.querySelector('.markdown-alert-tip')
    expect(alert?.querySelector('strong')?.textContent).toBe('bold')
    expect(alert?.querySelectorAll('li')).toHaveLength(2)
    expect(alert?.querySelector('pre code')?.textContent?.trimEnd()).toBe('const a = 1')
  })

  it('标记独占一行时，下一行的行内格式保留在正文里', async () => {
    const container = await renderSource('> [!NOTE]\n> **Heads up**')
    const alert = container.querySelector('.markdown-alert-note')
    expect(alert?.querySelector('strong')?.textContent).toBe('Heads up')
  })

  it('只有标记没有正文时仍渲染标题', async () => {
    const container = await renderSource('> [!WARNING]')
    const alert = container.querySelector('.markdown-alert-warning')
    expect(alert?.querySelector('.markdown-alert-title')?.textContent).toBe('Warning')
    expect(alert?.children).toHaveLength(1)
  })

  it('可以出现在列表项内部', async () => {
    const container = await renderSource('- item\n\n  > [!TIP]\n  > nested tip')
    expect(container.querySelector('li .markdown-alert-tip')?.textContent).toContain('nested tip')
  })

  it.each([
    ['标记同一行后面还有文字', '> [!NOTE] same line'],
    ['未知类型', '> [!UNKNOWN]\n> body'],
    ['标记不在第一段开头', '> intro\n> [!NOTE]\n> body'],
    ['普通引用', '> plain quote'],
  ])('%s 时保持为普通引用块', async (_name, source) => {
    const container = await renderSource(source)
    expect(container.querySelector('blockquote')).not.toBeNull()
    expect(container.querySelector('.markdown-alert')).toBeNull()
  })

  it('提示块之外的引用块不受影响', async () => {
    const container = await renderSource('> [!NOTE]\n> alert\n\n> normal quote')
    expect(container.querySelectorAll('.markdown-alert')).toHaveLength(1)
    expect(container.querySelectorAll('blockquote')).toHaveLength(1)
  })
})
