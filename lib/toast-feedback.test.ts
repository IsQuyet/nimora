import { describe, expect, it, vi, beforeEach } from 'vitest'
import { toast } from 'sonner'
import { notifyFeedback } from './toast-feedback'

describe('notifyFeedback', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('成功状态调用 toast.success 并透传 id', () => {
    const successSpy = vi.spyOn(toast, 'success').mockImplementation(() => 'toast-1')
    const errorSpy = vi.spyOn(toast, 'error').mockImplementation(() => 'toast-2')

    notifyFeedback({ status: 'success', message: '已保存。' }, { id: 'save-settings' })

    expect(successSpy).toHaveBeenCalledWith('已保存。', { id: 'save-settings' })
    expect(errorSpy).not.toHaveBeenCalled()
  })

  it('错误状态在 signInRequired 时附带登录操作按钮', () => {
    const errorSpy = vi.spyOn(toast, 'error').mockImplementation(() => 'toast-3')
    const onSignIn = vi.fn()

    notifyFeedback(
      { status: 'error', message: '请重新登录。', signInRequired: true },
      { id: 'site-settings', signInLabel: '登录', onSignIn },
    )

    expect(errorSpy).toHaveBeenCalledWith('请重新登录。', {
      id: 'site-settings',
      action: {
        label: '登录',
        onClick: onSignIn,
      },
    })
  })

  it('未标记 signInRequired 时不附带 action', () => {
    const errorSpy = vi.spyOn(toast, 'error').mockImplementation(() => 'toast-4')
    const onSignIn = vi.fn()

    notifyFeedback(
      { status: 'error', message: '链接格式无效。' },
      { signInLabel: '登录', onSignIn },
    )

    expect(errorSpy).toHaveBeenCalledWith('链接格式无效。', {})
  })
})
