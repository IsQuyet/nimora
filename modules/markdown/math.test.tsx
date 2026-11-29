import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { extractMarkdownHeadings } from './headings'

vi.mock('server-only', () => ({}))
import { MarkdownContent } from './server/content'

async function renderSource(source: string) {
  return render(await MarkdownContent({ source })).container
}

function tex(container: Element) {
  return Array.from(container.querySelectorAll('annotation[encoding="application/x-tex"]'))
    .map(node => node.textContent)
}

describe('数学公式', () => {
  it('独立成块的 $$ 公式渲染为 KaTeX 展示公式，不当作代码块', async () => {
    const container = await renderSource('$$\nE = mc^2\n$$')
    expect(container.querySelector('.katex-display .katex')).not.toBeNull()
    expect(tex(container)).toEqual(['E = mc^2'])
    expect(container.querySelector('pre')).toBeNull()
    expect(container.querySelector('button')).toBeNull()
  })

  it('句子中的 $$ 公式渲染为行内公式', async () => {
    const container = await renderSource('质能方程 $$E = mc^2$$ 描述了质量与能量的关系。')
    expect(container.querySelector('p .katex')).not.toBeNull()
    expect(container.querySelector('.katex-display')).toBeNull()
    expect(tex(container)).toEqual(['E = mc^2'])
    expect(container.querySelector('p')?.textContent).toContain('描述了质量与能量的关系。')
  })

  it('单个 $ 不会触发公式，价格文字保持原样', async () => {
    const container = await renderSource('价格从 $5 涨到 $10，再到 $20。')
    expect(container.querySelector('.katex')).toBeNull()
    expect(container.querySelector('p')?.textContent).toBe('价格从 $5 涨到 $10，再到 $20。')
  })

  it('公式里可以写中文，也可以出现在列表项内', async () => {
    const container = await renderSource('- 说明 $$\\text{面积} = \\pi r^2$$')
    expect(container.querySelector('li .katex')).not.toBeNull()
    expect(tex(container)).toEqual(['\\text{面积} = \\pi r^2'])
  })

  it('公式语法错误只影响该公式，不会让文章渲染失败', async () => {
    const container = await renderSource('前文\n\n$$\\frac{1}{$$\n\n后文 **加粗**')
    expect(container.textContent).toContain('前文')
    expect(container.textContent).toContain('后文')
    expect(container.querySelector('strong')?.textContent).toBe('加粗')
    expect(container.querySelector('.katex-error')).not.toBeNull()
  })

  it('代码块与行内代码里的 $$ 保持为代码原文', async () => {
    const container = await renderSource('行内 `$$x$$` 与代码块：\n\n```\n$$\ny\n$$\n```')
    expect(container.querySelector('.katex')).toBeNull()
    expect(container.querySelector('p code')?.textContent).toBe('$$x$$')
    expect(container.querySelector('pre code')?.textContent?.trimEnd()).toBe('$$\ny\n$$')
  })

  it('公式块里以 # 开头的行不会被当作标题，也不进入目录', () => {
    expect(extractMarkdownHeadings('## 真标题\n\n$$\n# not a heading\n$$')).toEqual([
      { id: '真标题', text: '真标题', depth: 2 },
    ])
  })
})
