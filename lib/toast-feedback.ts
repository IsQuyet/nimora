import { toast } from 'sonner'

export type FeedbackNotice = {
  status: 'success' | 'error'
  message: string
  signInRequired?: boolean
}

export type NotifyFeedbackOptions = {
  id?: string
  signInLabel?: string
  onSignIn?: () => void
}

/**
 * 将表单与操作结果统一推送到全站 Sonner Toast；
 * 保留页面内联状态栏用于可访问性及持久化上下文，避免长页面滚动后看不到报错。
 */
export function notifyFeedback(
  notice: FeedbackNotice,
  options?: NotifyFeedbackOptions,
) {
  const toastOptions = {
    ...(options?.id ? { id: options.id } : {}),
    ...(notice.signInRequired && options?.signInLabel && options?.onSignIn
      ? {
          action: {
            label: options.signInLabel,
            onClick: options.onSignIn,
          },
        }
      : {}),
  }

  if (notice.status === 'success') {
    toast.success(notice.message, toastOptions)
    return
  }

  toast.error(notice.message, toastOptions)
}
