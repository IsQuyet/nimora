import { fireEvent, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OverlayScrollbar } from './overlay-scrollbar'

describe('OverlayScrollbar', () => {
  const originalRaf = window.requestAnimationFrame
  const originalScrollTo = window.scrollTo

  beforeEach(() => {
    window.requestAnimationFrame = callback => {
      callback(0)
      return 1
    }
    window.scrollTo = vi.fn()
  })

  afterEach(() => {
    window.requestAnimationFrame = originalRaf
    window.scrollTo = originalScrollTo
    vi.restoreAllMocks()
  })

  it('页面无需滚动时隐藏，可滚动时按比例定位并在拖拽滑块时驱动 window.scrollTo', () => {
    let scrollHeight = 800
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 })
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      get: () => scrollHeight,
    })

    const { container } = render(<OverlayScrollbar />)
    const track = container.querySelector('[data-slot="overlay-scrollbar"]') as HTMLDivElement
    const thumb = track.firstElementChild as HTMLDivElement
    const thumbPill = thumb.firstElementChild as HTMLSpanElement

    expect(track.getAttribute('data-scrollable')).toBe('false')

    scrollHeight = 2400
    Object.defineProperty(track, 'clientHeight', { configurable: true, value: 800 })
    window.scrollY = 400
    fireEvent.scroll(window)

    expect(track.getAttribute('data-scrollable')).toBe('true')
    expect(track.getAttribute('data-active')).toBe('true')
    expect(Number.parseInt(thumb.style.height, 10)).toBeGreaterThanOrEqual(32)

    vi.spyOn(thumb, 'getBoundingClientRect').mockReturnValue({
      height: 264,
      width: 14,
      top: 0,
      left: 0,
      right: 14,
      bottom: 264,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    fireEvent.pointerDown(thumbPill, { button: 0, clientY: 100, pointerId: 1 })
    fireEvent.pointerMove(thumb, { clientY: 232, pointerId: 1 })
    fireEvent.pointerUp(thumb, { pointerId: 1 })

    expect(window.scrollTo).toHaveBeenCalledWith({
      top: expect.any(Number),
      behavior: 'instant',
    })
  })
})
