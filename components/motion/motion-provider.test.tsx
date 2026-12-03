import { act, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { saveLocalReducedMotion } from '@/lib/motion-preference'
import { AppMotionProvider, useReducedMotionPreference } from './motion-provider'

function MotionStatusProbe() {
  const { preference, shouldReduceMotion } = useReducedMotionPreference()
  return (
    <output data-testid="motion-probe">
      {preference}:{shouldReduceMotion ? 'reduced' : 'animated'}
    </output>
  )
}

function mockReducedMotionMedia(initialMatches: boolean) {
  let matches = initialMatches
  const listeners = new Set<(event: MediaQueryListEvent) => void>()

  const mql = {
    get matches() {
      return matches
    },
    media: '(prefers-reduced-motion: reduce)',
    addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.add(listener)
    },
    removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) => {
      listeners.delete(listener)
    },
  } as unknown as MediaQueryList

  vi.stubGlobal('matchMedia', vi.fn(() => mql))

  return {
    setMatches(next: boolean) {
      matches = next
      for (const listener of listeners) {
        listener({ matches: next, media: mql.media } as MediaQueryListEvent)
      }
    },
  }
}

describe('AppMotionProvider 实时减弱动效全链路状态', () => {
  beforeEach(() => {
    window.localStorage.clear()
    delete document.documentElement.dataset.reducedMotion
    vi.unstubAllGlobals()
  })

  it('在系统偏好与访客三态切换间实时联动，normal 可覆盖系统减弱动效', () => {
    const media = mockReducedMotionMedia(true)

    render(
      <AppMotionProvider>
        <MotionStatusProbe />
      </AppMotionProvider>,
    )

    // 默认 system + OS 开启减弱动效 -> reduced
    expect(screen.getByTestId('motion-probe').textContent).toBe('system:reduced')

    // 访客切至 normal -> 即时覆盖 OS 偏好恢复动效
    act(() => {
      saveLocalReducedMotion('normal')
    })
    expect(screen.getByTestId('motion-probe').textContent).toBe('normal:animated')

    // 切回 system 且 OS 关闭减弱动效 -> animated
    act(() => {
      saveLocalReducedMotion('system')
      media.setMatches(false)
    })
    expect(screen.getByTestId('motion-probe').textContent).toBe('system:animated')

    // 访客主动开启 reduce -> 即时生效 reduced
    act(() => {
      saveLocalReducedMotion('reduce')
    })
    expect(screen.getByTestId('motion-probe').textContent).toBe('reduce:reduced')
  })
})
