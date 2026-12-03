import { fireEvent, render, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppMotionProvider } from './motion-provider'
import { Tilt } from './tilt'

function mockMatchMedia(finePointer: boolean, reducedMotion = false) {
  window.matchMedia = vi.fn((query: string) => ({
    matches: query.includes('prefers-reduced-motion')
      ? reducedMotion
      : query.includes('pointer: fine')
        ? finePointer
        : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as unknown as typeof window.matchMedia
}

describe('Tilt 3D 微倾容器', () => {
  beforeEach(() => {
    window.localStorage.clear()
    delete document.documentElement.dataset.reducedMotion
  })

  it('在桌面精细指针下随鼠标位置微倾，离开后平滑归零', async () => {
    mockMatchMedia(true, false)
    const { container } = render(
      <AppMotionProvider>
        <Tilt rotationFactor={5}>
          <div>画廊作品</div>
        </Tilt>
      </AppMotionProvider>,
    )

    const host = container.firstElementChild as HTMLElement
    vi.spyOn(host, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 200,
      right: 200,
      bottom: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    // 初始静止时保持 transform: none
    expect(host.style.transform).toBe('none')

    fireEvent.mouseMove(host, { clientX: 200, clientY: 0 })
    await waitFor(() => {
      expect(host.style.transform).toContain('perspective(1000px)')
    })

    fireEvent.mouseLeave(host)
    await waitFor(() => {
      expect(host.style.transform).toBe('none')
    })
  })

  it('在开启减弱动效或非精细指针设备上保持静止不倾斜', () => {
    mockMatchMedia(true, true)
    const { container } = render(
      <AppMotionProvider>
        <Tilt rotationFactor={5}>
          <div>画廊作品</div>
        </Tilt>
      </AppMotionProvider>,
    )

    const host = container.firstElementChild as HTMLElement
    vi.spyOn(host, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      width: 200,
      height: 200,
      right: 200,
      bottom: 200,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    fireEvent.mouseMove(host, { clientX: 200, clientY: 0 })
    expect(host.style.transform).toBe('none')
  })
})
