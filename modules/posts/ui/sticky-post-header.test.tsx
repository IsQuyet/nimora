import { createRef } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MarkdownHeading } from '@/modules/markdown/headings'
import { StickyPostHeader } from './sticky-post-header'

const headings: MarkdownHeading[] = [
  { id: 'sec-1', text: 'First section', depth: 2 },
  { id: 'sec-2', text: 'Second section', depth: 2 },
]

describe('StickyPostHeader', () => {
  let observerCallback: ((entries: IntersectionObserverEntry[]) => void) | null = null

  beforeEach(() => {
    document.body.innerHTML = ''
    for (const h of headings) {
      const el = document.createElement('h2')
      el.id = h.id
      el.textContent = h.text
      document.body.appendChild(el)
    }
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(cb => {
      cb(0)
      return 1
    })
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: IntersectionObserverEntry[]) => void) {
          observerCallback = callback
        }
        observe() {}
        disconnect() {}
      },
    )
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('未滚到第一个二级标题时不提前显示章节，滚过后再展示且移动端不隐藏', () => {
    const tops: Record<string, number> = { 'sec-1': 240, 'sec-2': 640 }
    for (const h of headings) {
      vi.spyOn(document.getElementById(h.id)!, 'getBoundingClientRect').mockImplementation(() => ({
        top: tops[h.id],
        bottom: tops[h.id] + 24,
        left: 0,
        right: 200,
        width: 200,
        height: 24,
        x: 0,
        y: tops[h.id],
        toJSON: () => ({}),
      }))
    }

    const sentinelRef = createRef<HTMLElement>()
    const header = document.createElement('header')
    document.body.appendChild(header)
    sentinelRef.current = header

    render(<StickyPostHeader title="Post title" headings={headings} sentinelRef={sentinelRef} />)

    act(() => {
      observerCallback?.([
        {
          isIntersecting: false,
          boundingClientRect: { bottom: 20 } as DOMRectReadOnly,
        } as IntersectionObserverEntry,
      ])
    })

    const region = screen.getByRole('region', { name: 'Post title' })
    expect(region.textContent).toContain('Post title')
    expect(region.textContent).not.toContain('First section')

    act(() => {
      tops['sec-1'] = 40
      fireEvent.scroll(window)
    })

    const headingLabel = within(region).getByText('First section')
    expect(headingLabel.className).not.toContain('hidden')
    expect(region.textContent).toContain('/')

    // 点击吸顶折叠标题栏直接就地向下展开目录，选中章节后收起并滚动定位
    const scrollIntoViewSpy = vi.fn()
    document.getElementById('sec-2')!.scrollIntoView = scrollIntoViewSpy
    const tocToggle = within(region).getByRole('button', { name: 'On this page: First section' })
    expect(tocToggle.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(tocToggle)
    expect(tocToggle.getAttribute('aria-expanded')).toBe('true')

    const nav = within(region).getByRole('navigation', { name: 'On this page' })
    fireEvent.click(within(nav).getByRole('link', { name: 'Second section' }))
    expect(tocToggle.getAttribute('aria-expanded')).toBe('false')
    expect(scrollIntoViewSpy).toHaveBeenCalledTimes(1)
  })
})
