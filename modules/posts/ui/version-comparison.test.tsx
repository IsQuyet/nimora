import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MarkdownComparison, type ComparedArticle } from './version-comparison'

vi.mock('@/modules/markdown/ui/preview-loader', () => ({
  MarkdownPreviewLoader: ({ source }: { source: string }) => <div>{source}</div>,
}))

const baseline: ComparedArticle = {
  label: 'Baseline version',
  versionShortId: 'a1b2c3d',
  title: 'Baseline title',
  date: '2026-06-15',
  body: 'Intro stay\n\nMiddle unchanged 1\n\nMiddle unchanged 2\n\nMiddle unchanged 3\n\n# Old heading',
  category: 'Notes',
  tags: ['v1'],
  coverImage: '',
}

const compared: ComparedArticle = {
  label: 'Current editor',
  versionShortId: null,
  title: 'Updated title',
  date: '2026-06-20',
  body: 'Intro stay\n\nMiddle unchanged 1\n\nMiddle unchanged 2\n\nMiddle unchanged 3\n\n# New heading',
  category: 'Essays',
  tags: ['v2'],
  coverImage: 'https://example.test/cover.webp',
}

describe('统一文章差异对照', () => {
  it('默认以渲染块级 Diff 展示元数据与正文差异，支持仅展开单个变化块的源码 Diff', () => {
    render(<MarkdownComparison baseline={baseline} compared={compared} />)
    const comparison = screen.getByRole('region')

    expect(comparison.textContent).toContain('Baseline')
    expect(comparison.textContent).toContain('Updated')
    expect(comparison.textContent).toContain('2026-06-')
    expect(comparison.textContent).toContain('15')
    expect(comparison.textContent).toContain('20')
    expect(comparison.textContent).toContain('Notes')
    expect(comparison.textContent).toContain('Essays')

    // 折叠未变更块并支持展开
    const expandFold = within(comparison).getByRole('button', { name: /Show 3 unchanged blocks/ })
    fireEvent.click(expandFold)
    expect(within(comparison).getByText('Middle unchanged 1')).toBeDefined()

    // 单块展开源码 Diff，不影响其它块继续保持渲染态
    const sourceToggle = within(comparison).getByRole('button', { name: 'View source diff' })
    fireEvent.click(sourceToggle)
    expect(within(comparison).getByRole('button', { name: 'Hide source diff' })).toBeDefined()
    expect(within(comparison).getByText('# Old heading')).toBeDefined()
    expect(within(comparison).getByText('# New heading')).toBeDefined()
  })

  it('低干扰标注仅源码格式变化的块，并允许按需查看源码差异', () => {
    render(
      <MarkdownComparison
        baseline={{ ...baseline, body: 'Hello __world__\n\nStay same' }}
        compared={{ ...baseline, label: 'Edited', body: 'Hello **world**\n\nStay same' }}
      />,
    )
    expect(screen.getByText('Format only')).toBeDefined()
    fireEvent.click(screen.getByRole('button', { name: 'View source diff' }))
    expect(screen.getAllByText('Hello __world__').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Hello **world**').length).toBeGreaterThan(0)
  })

  it('支持切换默认源码 Diff 视图与全文展开偏好，无基线时直接渲染预览', () => {
    render(
      <MarkdownComparison
        defaultViewMode="source"
        defaultFoldUnchanged={false}
        baseline={baseline}
        compared={compared}
      />,
    )
    expect(screen.getAllByText('Middle unchanged 2').length).toBeGreaterThan(0)
    expect(screen.getAllByText('# New heading').length).toBeGreaterThan(0)

    const { rerender } = render(<MarkdownComparison baseline={null} compared={compared} />)
    expect(screen.getAllByText(/Intro stay/).length).toBeGreaterThan(0)

    rerender(<MarkdownComparison baseline={baseline} compared={{ ...baseline, label: 'Same' }} />)
    expect(screen.getByText('These versions have no content differences.')).toBeDefined()
  })
})
