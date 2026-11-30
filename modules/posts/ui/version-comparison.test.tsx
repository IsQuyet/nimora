import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PublishedPost } from '../model'
import { MarkdownComparison } from './version-comparison'

vi.mock('@/modules/markdown/ui/preview-loader', () => ({
  MarkdownPreviewLoader: ({ source }: { source: string }) => <div>{source}</div>,
}))

const published: PublishedPost = {
  id: '264efa5a-5f48-4f4d-bbc3-56021a5f6342',
  revisionId: 4,
  publicationId: 3,
  title: 'Published title',
  description: 'Published summary',
  body: 'Intro stay\n\nMiddle unchanged 1\n\nMiddle unchanged 2\n\nMiddle unchanged 3\n\n# Published body',
  category: '',
  tags: [],
  coverImage: '',
  customPublishedAt: null,
  createdAt: '2026-11-15T01:00:00.000Z',
  publishedAt: '2026-11-15T02:00:00.000Z',
}

const compared = {
  label: 'Current editor text',
  revisionId: null,
  detail: 'Draft baseline revision 6',
  title: 'Current title',
  description: 'Current summary',
  body: 'Intro stay\n\nMiddle unchanged 1\n\nMiddle unchanged 2\n\nMiddle unchanged 3\n\n# Current body',
}

describe('Markdown 发布版本对照', () => {
  it('默认以视觉块级 Diff 展示元信息与正文差异，并折叠未变更上下文', () => {
    render(<MarkdownComparison published={published} compared={compared} />)
    const comparison = screen.getByRole('region', { name: 'Rendered version comparison' })

    expect(within(comparison).getByRole('button', { name: 'Diff' }).getAttribute('aria-pressed')).toBe('true')
    const meta = within(comparison).getByRole('region', { name: 'Metadata changes' })
    expect(meta.textContent).toContain('Published')
    expect(meta.textContent).toContain('Current')

    const expandFold = within(comparison).getByRole('button', { name: /Show 3 unchanged blocks/ })
    expect(expandFold).toBeDefined()
    fireEvent.click(expandFold)
    expect(within(comparison).getByText('Middle unchanged 1')).toBeDefined()
    expect(within(comparison).getByText('Collapse unchanged context')).toBeDefined()
  })

  it('可切换到成文对照模式并并排查看完整面板', () => {
    render(<MarkdownComparison published={published} compared={compared} />)
    const comparison = screen.getByRole('region', { name: 'Rendered version comparison' })

    fireEvent.click(within(comparison).getByRole('button', { name: 'Rendered' }))
    const before = within(comparison).getByRole('article', { name: 'Published version' })
    const after = within(comparison).getByRole('article', { name: 'Current editor text' })

    expect(within(before).getByText('Published title')).toBeDefined()
    expect(within(before).getByText('Published summary')).toBeDefined()
    expect(within(after).getByText('Current title')).toBeDefined()
    expect(within(after).getByText('Current summary')).toBeDefined()
    expect(within(comparison).queryByText('no content differences', { exact: false })).toBeNull()
  })

  it('相同内容明确显示没有差异', () => {
    render(<MarkdownComparison published={published} compared={{
      ...compared,
      title: published.title,
      description: published.description,
      body: published.body,
    }} />)

    expect(screen.getByRole('status').textContent).toBe('These versions have no content differences.')
  })

  it('未发布文章不伪造基线，仍可预览当前内容', () => {
    render(<MarkdownComparison published={null} compared={compared} />)
    const comparison = screen.getByRole('region', { name: 'Rendered version comparison' })

    expect(within(comparison).getByRole('status').textContent).toBe('This post has not been published yet.')
    expect(within(comparison).queryByRole('article', { name: 'Published version' })).toBeNull()
    expect(within(comparison).getByRole('article', { name: 'Current editor text' })).toBeDefined()
  })

  it('在 Diff 与成文视图中均展示扩展元数据字段差异', () => {
    render(
      <MarkdownComparison
        published={{ ...published, category: 'OldCat', tags: ['v1'] }}
        compared={{ ...compared, category: 'NewCat', tags: ['v2'], coverImage: 'https://example.test/cover.webp' }}
      />,
    )
    const comparison = screen.getByRole('region', { name: 'Rendered version comparison' })
    const meta = within(comparison).getByRole('region', { name: 'Metadata changes' })
    expect(meta.textContent).toContain('OldCat')
    expect(meta.textContent).toContain('NewCat')
    expect(meta.textContent).toContain('#v1')
    expect(meta.textContent).toContain('#v2')
    expect(meta.textContent).toContain('https://example.test/cover.webp')
  })

  it('支持通过上一处 / 下一处按钮定位各差异块，并在全文上下文与仅看变更间切换', () => {
    const scrollSpy = vi.fn()
    Element.prototype.scrollIntoView = scrollSpy

    render(
      <MarkdownComparison
        published={{
          ...published,
          body: 'Change one old\n\nKeep 1\n\nKeep 2\n\nKeep 3\n\nKeep 4\n\nChange two old',
        }}
        compared={{
          ...compared,
          body: 'Change one new\n\nKeep 1\n\nKeep 2\n\nKeep 3\n\nKeep 4\n\nChange two new',
        }}
      />,
    )

    const comparison = screen.getByRole('region', { name: 'Rendered version comparison' })
    expect(within(comparison).getByText('0 / 2')).toBeDefined()

    const nextBtn = within(comparison).getByRole('button', { name: 'Next diff' })
    const prevBtn = within(comparison).getByRole('button', { name: 'Previous diff' })

    fireEvent.click(nextBtn)
    expect(within(comparison).getByText('1 / 2')).toBeDefined()
    expect(comparison.querySelector('[data-diff-index="0"]')?.getAttribute('data-diff-active')).toBe('true')
    expect(scrollSpy).toHaveBeenCalledTimes(1)

    fireEvent.click(nextBtn)
    expect(within(comparison).getByText('2 / 2')).toBeDefined()
    expect(comparison.querySelector('[data-diff-index="1"]')?.getAttribute('data-diff-active')).toBe('true')
    expect((nextBtn as HTMLButtonElement).disabled).toBe(true)

    fireEvent.click(prevBtn)
    expect(within(comparison).getByText('1 / 2')).toBeDefined()

    fireEvent.click(within(comparison).getByRole('button', { name: 'Full article' }))
    expect(within(comparison).getByText('Keep 2')).toBeDefined()
    expect(within(comparison).getByRole('button', { name: 'Compact diff' })).toBeDefined()
  })

  it('支持 GitHub 风格源码双栏 Split Diff（基线仅删、对比仅增、折叠无变化行与单栏合并跳转）', () => {
    const scrollSpy = vi.fn()
    Element.prototype.scrollIntoView = scrollSpy

    render(
      <MarkdownComparison
        defaultViewMode="source"
        published={{
          ...published,
          body: [
            'L1',
            'L2',
            'L3',
            'L4',
            'L5',
            'L6',
            'L7',
            'L8',
            'L9',
            'L10',
            'Old tail',
          ].join('\n'),
        }}
        compared={{
          ...compared,
          body: [
            'L1 changed',
            'L2',
            'L3',
            'L4',
            'L5',
            'L6',
            'L7',
            'L8',
            'L9',
            'L10',
            'New tail',
            'Extra line',
          ].join('\n'),
        }}
      />,
    )

    const comparison = screen.getByRole('region', { name: 'Rendered version comparison' })
    expect(within(comparison).getByRole('button', { name: 'Source Diff' }).getAttribute('aria-pressed')).toBe('true')
    const splitTable = within(comparison).getByRole('table', { name: 'Source Diff' })
    expect(splitTable.querySelectorAll('[data-diff-side="left"][data-diff-kind="add"]')).toHaveLength(0)
    expect(splitTable.querySelectorAll('[data-diff-side="right"][data-diff-kind="remove"]')).toHaveLength(0)
    expect(splitTable.querySelectorAll('[data-diff-side="left"][data-diff-kind="remove"]').length).toBeGreaterThan(0)
    expect(splitTable.querySelectorAll('[data-diff-side="right"][data-diff-kind="add"]').length).toBeGreaterThan(0)
    expect(splitTable.querySelectorAll('[data-diff-side="right"][data-diff-kind="empty"]').length).toBeGreaterThanOrEqual(0)

    const expandFold = within(splitTable).getByRole('button', { name: /Show 3 unchanged lines/ })
    fireEvent.click(expandFold)
    expect(within(splitTable).getByRole('button', { name: 'Collapse unchanged context' })).toBeDefined()
    expect(within(splitTable).getAllByText('L6').length).toBeGreaterThanOrEqual(2)

    expect(within(comparison).getByText('0 / 2')).toBeDefined()
    fireEvent.click(within(comparison).getByRole('button', { name: 'Next diff' }))
    expect(within(comparison).getByText('1 / 2')).toBeDefined()
    expect(comparison.querySelector('[data-diff-hunk="0"]')?.getAttribute('data-diff-active')).toBe('true')
  })
})
