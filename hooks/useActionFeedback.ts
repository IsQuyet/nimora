'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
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
 * 一次调用同时更新内联状态栏（可访问性/持久化上下文）并推送 Sonner Toast，
 * 遇到 `signInRequired` 时自动附带登录跳转操作，不传递固定 id 以保留原生叠卡展开。
 */
export function useActionFeedback(options?: { onSignIn?: () => void }) {
  const { t } = useI18n()
  const [feedback, setFeedback] = useState<FeedbackNotice | null>(null)
  const onSignIn = options?.onSignIn ?? navigateToLogin

  const notify = useCallback(
    (notice: FeedbackNotice) => {
      setFeedback(notice)
      notifyFeedback(notice, {
        signInLabel: t.authUi.signInTitle,
        onSignIn,
      })
    },
    [onSignIn, t.authUi.signInTitle],
  )

  const clear = useCallback(() => {
    setFeedback(null)
  }, [])

  const toastOnly = useCallback(
    (notice: FeedbackNotice) => {
      notifyFeedback(notice, {
        signInLabel: t.authUi.signInTitle,
        onSignIn,
      })
    },
    [onSignIn, t.authUi.signInTitle],
  )

  return {
    feedback,
    notify,
    clear,
    toastOnly,
  }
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
