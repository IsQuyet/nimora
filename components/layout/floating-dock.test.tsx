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

function createControllableViewport(initialMobile: boolean) {
  let isDesktop = !initialMobile
  let vvHeight = 800
  const mediaListeners = new Set<() => void>()
  const vvListeners = new Set<() => void>()

  Object.defineProperty(window, 'innerHeight', {
    writable: true,
    configurable: true,
    value: 800,
  })

  const mediaQuery = {
    get matches() {
      return isDesktop
    },
    media: '(min-width: 52.5rem)',
    addEventListener: (_event: string, listener: () => void) => {
      mediaListeners.add(listener)
    },
    removeEventListener: (_event: string, listener: () => void) => {
      mediaListeners.delete(listener)
    },
  }

  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    configurable: true,
    value: vi.fn().mockReturnValue(mediaQuery),
  })

  const visualViewport = {
    offsetTop: 0,
    get height() {
      return vvHeight
    },
    addEventListener: (_event: string, listener: () => void) => {
      vvListeners.add(listener)
    },
    removeEventListener: (_event: string, listener: () => void) => {
      vvListeners.delete(listener)
    },
  }

  Object.defineProperty(window, 'visualViewport', {
    writable: true,
    configurable: true,
    value: visualViewport,
  })

  return {
    setMobile(next: boolean) {
      isDesktop = !next
      for (const listener of mediaListeners) listener()
    },
    setKeyboardHeight(occludedPx: number) {
      vvHeight = 800 - occludedPx
      for (const listener of vvListeners) listener()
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
    createControllableViewport(false)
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

  it('移动端仅在真实软键盘弹起时退避，软键盘收起即使编辑器仍聚焦也立刻归位；忽略地址栏小幅波动', () => {
    const viewport = createControllableViewport(true)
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

    // 单纯聚焦输入框（无软键盘）不隐藏 Dock
    act(() => {
      input.focus()
      fireEvent.focusIn(input)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBeNull()

    // 浏览器地址栏波动（50px < 80px 阈值）不误隐藏
    act(() => {
      viewport.setKeyboardHeight(50)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBeNull()

    // 真实软键盘弹起（300px）时退避
    act(() => {
      viewport.setKeyboardHeight(300)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')

    // 切到桌面端视口时立即恢复常驻
    act(() => {
      viewport.setMobile(false)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBeNull()

    // 切回移动端且软键盘仍弹起时保持退避
    act(() => {
      viewport.setMobile(true)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')

    // 系统原生按钮收起软键盘（此时 input 仍保持 focus，不发 blur）：Dock 立刻归位，绝不卡死
    act(() => {
      viewport.setKeyboardHeight(0)
    })
    expect(document.activeElement).toBe(input)
    expect(wrapper.getAttribute('aria-hidden')).toBeNull()
  })

  it('移动端下滑收起、上滑浮现，且聚焦波动不干扰滚动收起状态', () => {
    createControllableViewport(true)
    Object.defineProperty(document.documentElement, 'scrollHeight', { value: 2400, configurable: true })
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

    act(() => {
      window.scrollY = 200
      fireEvent.scroll(window)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')

    act(() => {
      input.focus()
      fireEvent.focusIn(input)
      input.blur()
      fireEvent.focusOut(input)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBe('true')

    act(() => {
      window.scrollY = 160
      fireEvent.scroll(window)
    })
    expect(wrapper.getAttribute('aria-hidden')).toBeNull()
  })

  it('automatically hides when an open dialog/sheet appears in the DOM', () => {
    createControllableViewport(false)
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
