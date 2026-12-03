// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useBeforeUnload } from './useBeforeUnload'

describe('useBeforeUnload', () => {
  it('dirty 为 true 时拦截 beforeunload，变为 false 后移除监听', () => {
    const { rerender } = renderHook(({ dirty }: { dirty: boolean }) => useBeforeUnload(dirty), {
      initialProps: { dirty: false },
    })

    const cleanEvent = new Event('beforeunload', { cancelable: true })
    const cleanPrevent = vi.spyOn(cleanEvent, 'preventDefault')
    window.dispatchEvent(cleanEvent)
    expect(cleanPrevent).not.toHaveBeenCalled()

    rerender({ dirty: true })
    const dirtyEvent = new Event('beforeunload', { cancelable: true })
    const dirtyPrevent = vi.spyOn(dirtyEvent, 'preventDefault')
    window.dispatchEvent(dirtyEvent)
    expect(dirtyPrevent).toHaveBeenCalledTimes(1)

    rerender({ dirty: false })
    const afterCleanEvent = new Event('beforeunload', { cancelable: true })
    const afterCleanPrevent = vi.spyOn(afterCleanEvent, 'preventDefault')
    window.dispatchEvent(afterCleanEvent)
    expect(afterCleanPrevent).not.toHaveBeenCalled()
  })
})
