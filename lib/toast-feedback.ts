import { toast } from 'sonner'

export type FeedbackNotice = {
  status: 'success' | 'error'
  message: string
  signInRequired?: boolean
}

export type NotifyFeedbackOptions = {
  signInLabel?: string
  onSignIn?: () => void
}

/**
 * 将操作结果推送到全站 Sonner Toast，保持 Sonner 原生叠卡与展开行为；
 * 当结果要求重新登录时自动附带登录跳转操作按钮。
 */
export function notifyFeedback(
  notice: FeedbackNotice,
  options?: NotifyFeedbackOptions,
) {
  const toastOptions =
    notice.signInRequired && options?.signInLabel && options?.onSignIn
      ? {
          action: {
            label: options.signInLabel,
            onClick: options.onSignIn,
          },
        }
      : undefined

  if (notice.status === 'success') {
    toast.success(notice.message, toastOptions)
    return
  }

  toast.error(notice.message, toastOptions)
}
