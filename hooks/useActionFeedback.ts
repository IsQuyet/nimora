'use client'

import { useCallback, useEffect, useRef } from 'react'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { notifyFeedback, type FeedbackNotice } from '@/lib/toast-feedback'

export type { FeedbackNotice }

function navigateToLogin() {
  if (typeof window !== 'undefined') {
    window.location.assign(routes.admin.login)
  }
}

/**
 * 与服务端 `runAdminAction` 对称的客户端反馈唯一出口：
 * 操作结果统一由 Sonner Toast 承接（保留原生叠卡展开），不再在页面角落堆叠冗余内联提示条；
 * 遇到 `signInRequired` 时自动在 Toast 上附带登录跳转操作按钮。
 */
export function useActionFeedback(options?: { onSignIn?: () => void }) {
  const { t } = useI18n()
  const onSignIn = options?.onSignIn ?? navigateToLogin

  const notify = useCallback(
    (notice: FeedbackNotice) => {
      notifyFeedback(notice, {
        signInLabel: t.authUi.signInTitle,
        onSignIn,
      })
    },
    [onSignIn, t.authUi.signInTitle],
  )

  return { notify }
}

export type ActionStateShape = {
  status: string
  message?: string
  signInRequired?: boolean
}

/**
 * 为使用 React `useActionState` 的 `<form action={...}>` 自动桥接 Sonner Toast：
 * 仅在 `state` 对象引用发生真实更新且状态为错误/无效/成功并带消息时触发一次。
 */
export function useActionStateToast(
  state: ActionStateShape,
  options?: { onSignIn?: () => void },
) {
  const { t } = useI18n()
  const previousRef = useRef(state)
  const onSignIn = options?.onSignIn ?? navigateToLogin

  useEffect(() => {
    if (previousRef.current === state) return
    previousRef.current = state

    if (!state.message) return
    if (state.status === 'success') {
      notifyFeedback({ status: 'success', message: state.message })
      return
    }
    if (state.status === 'error' || state.status === 'invalid') {
      notifyFeedback(
        {
          status: 'error',
          message: state.message,
          signInRequired: state.signInRequired,
        },
        {
          signInLabel: t.authUi.signInTitle,
          onSignIn,
        },
      )
    }
  }, [onSignIn, state, t.authUi.signInTitle])
}
