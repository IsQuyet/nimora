// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  FloatingDock,
  FloatingDockButton,
  FloatingDockDivider,
  FloatingDockSegment,
  FloatingDockStatus,
} from './floating-dock'

function createControllableMatchMedia(initialMobile: boolean) {
  let isDesktop = !initialMobile
  const listeners = new Set<() => void>()

  const mediaQuery = {
    get matches() {
      return isDesktop
    },
    media: '(min-width: 52.5rem)',
    addEventListener: (_event: string, listener: () => void) => {
      listeners.add(listener)
    },
    removeEventListener: (_event: string, listener: () => void) => {
      listeners.delete(listener)
    },
  }

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockReturnValue(mediaQuery),
  })

  return {
    setMobile(next: boolean) {
      isDesktop = !next
      for (const listener of listeners) {
        listener()
      }
    },
  }
}

describe('FloatingDock', () => {
  afterEach(() => {
    cleanup()
    document.body.innerHTML = ''
    vi.restoreAllMocks()
  })

  it('renders dock buttons, segments, status indicator, and handles clicks', () => {
    createControllableMatchMedia(false)
    const onToc = vi.fn()
    const onMode = vi.fn()
    const onStatus = vi.fn()
    render(
      <FloatingDock label="Page actions">
        <FloatingDockSegment
          label="View mode"
          value="source"
          onValueChange={onMode}
          options={[
            { value: 'source', label: 'Source' },
            { value: 'preview', label: 'Preview' },
          ]}
        />
        <FloatingDockDivider />
        <FloatingDockButton icon={<span>T</span>} label="Contents" onClick={onToc} />
        <FloatingDockStatus label="Save state" text="Saved" tone="active" liveRole="status" onClick={onStatus} />
        <FloatingDockButton icon={<span>C</span>} label="Comments" badge={3} tone="primary" />
      </FloatingDock>,
    )

    const nav = screen.getByRole('navigation', { name: 'Page actions' })
    expect(nav).toBeTruthy()
    expect(nav.parentElement?.className).not.toContain('md:hidden')
    expect(screen.getByText('3')).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe('Saved')

    fireEvent.click(screen.getByRole('button', { name: 'Preview' }))
    expect(onMode).toHaveBeenCalledWith('preview')

    fireEvent.click(screen.getByRole('button', { name: 'Contents' }))
    expect(onToc).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: 'Save state' }))
    expect(onStatus).toHaveBeenCalledTimes(1)
  })

  it('仅在移动端因输入聚焦自动退避，桌面端聚焦输入时保持常驻，且跨断点即时同步', async () => {
    const viewport = createControllableMatchMedia(true)
    render(
      <div>
        <input aria-label="Editor input" />
        <FloatingDock label="Article tools">
          <FloatingDockButton icon={<span>T</span>} label="Contents" />
        </FloatingDock>
      </div>,
    )

    const input = screen.getByLabelText('Editor input')
    const wrapper = screen.getByRole('navigation', { name: 'Article tools' }).parentElement!
    expect(wrapper.getAttribute('aria-hidden')).toBeNull()

    // 移动端聚焦输入框：Dock 立即让位隐藏
    act(() => {
      input.focus()
      fireEvent.focusIn(input)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')

    // 窗口拉宽切到桌面端（保持焦点仍在输入框内）：Dock 立即恢复常驻
    act(() => {
      viewport.setMobile(false)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBeNull()

    // 窗口再次拉窄切回移动端（焦点仍在输入框内）：Dock 立即重新退避
    act(() => {
      viewport.setMobile(true)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')

    // 移动端失焦：模拟真实浏览器时序（触发 focusout 瞬间 activeElement 尚未切离 input）
    await act(async () => {
      fireEvent.focusOut(input, { relatedTarget: null })
      input.blur()
      await Promise.resolve()
    })
    expect(wrapper.getAttribute('aria-hidden')).toBeNull()
  })

  it('移动端下滑收起、上滑浮现，且短暂焦点波动绝不破坏已收起状态', async () => {
    createControllableMatchMedia(true)
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 2400, configurable: true })
    Object.defineProperty(window, 'innerHeight', { value: 700, configurable: true })
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true })

    render(
      <div>
        <input aria-label="Transient input" />
        <FloatingDock label="History tools" visibility="mobile">
          <FloatingDockButton icon={<span>H</span>} label="History" />
        </FloatingDock>
      </div>,
    )

    const input = screen.getByLabelText('Transient input')
    const wrapper = screen.getByRole('navigation', { name: 'History tools' }).parentElement!
    expect(wrapper.className).toContain('md:hidden')
    expect(wrapper.getAttribute('aria-hidden')).toBeNull()

    // 下滑收起 Dock
    act(() => {
      window.scrollY = 200
      fireEvent.scroll(window)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')

    // 模拟 iOS Safari 短暂聚焦/失焦：绝不能把本来下滑收起的 Dock 意外弹出来
    await act(async () => {
      input.focus()
      fireEvent.focusIn(input)
      fireEvent.focusOut(input, { relatedTarget: null })
      input.blur()
      await Promise.resolve()
    })
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')

    // 主动上滑后正常浮现
    act(() => {
      window.scrollY = 160
      fireEvent.scroll(window)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBeNull()
  })

  it('automatically hides when an open dialog/sheet appears in the DOM', () => {
    createControllableMatchMedia(false)
    const { container } = render(
      <div>
        <div role="dialog" data-state="open">
          Drawer
        </div>
        <FloatingDock label="Article tools">
          <FloatingDockButton icon={<span>T</span>} label="Contents" />
        </FloatingDock>
      </div>,
    )

    const wrapper = container.querySelector('[data-floating-dock]')!
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')
  })
})
