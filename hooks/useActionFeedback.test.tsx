// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { EnI18nProvider } from '@/lib/i18n/provider-en'
import { useActionFeedback, useActionStateToast, type ActionStateShape } from './useActionFeedback'

function wrapper({ children }: { children: React.ReactNode }) {
  return <EnI18nProvider preference="en">{children}</EnI18nProvider>
}

describe('useActionFeedback', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('notify 同时更新内联 feedback 状态并触发 Sonner Toast，clear 清空内联状态', () => {
    const successSpy = vi.spyOn(toast, 'success').mockImplementation(() => 't-1')
    const { result } = renderHook(() => useActionFeedback(), { wrapper })

    expect(result.current.feedback).toBeNull()

    act(() => {
      result.current.notify({ status: 'success', message: 'Saved.' })
    })

    expect(result.current.feedback).toEqual({ status: 'success', message: 'Saved.' })
    expect(successSpy).toHaveBeenCalledWith('Saved.', undefined)

    act(() => {
      result.current.clear()
    })

    expect(result.current.feedback).toBeNull()
  })

  it('signInRequired 错误附带跳转登录页操作', () => {
    const errorSpy = vi.spyOn(toast, 'error').mockImplementation(() => 't-2')
    const onSignIn = vi.fn()
    const { result } = renderHook(() => useActionFeedback({ onSignIn }), { wrapper })

    act(() => {
      result.current.notify({ status: 'error', message: 'Expired', signInRequired: true })
    })

    expect(errorSpy).toHaveBeenCalledTimes(1)
    const options = errorSpy.mock.calls[0]?.[1] as { action?: { onClick: () => void } }
    options.action?.onClick()
    expect(onSignIn).toHaveBeenCalledTimes(1)
  })
})

describe('useActionStateToast', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('仅在 state 引用变更且带消息时触发 Toast', () => {
    const errorSpy = vi.spyOn(toast, 'error').mockImplementation(() => 't-3')
    const initial: ActionStateShape = { status: 'idle' }

    const { rerender } = renderHook(
      ({ state }: { state: ActionStateShape }) => useActionStateToast(state),
      { initialProps: { state: initial }, wrapper },
    )

    expect(errorSpy).not.toHaveBeenCalled()

    rerender({ state: { status: 'error', message: 'Import failed.' } })
    expect(errorSpy).toHaveBeenCalledWith('Import failed.', undefined)
  })
})
