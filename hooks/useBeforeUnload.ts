'use client'

import { useEffect } from 'react'

/**
 * 表单存在未保存修改时注册浏览器原生 `beforeunload` 离开拦截，
 * 防止误关标签页或误刷新导致已填内容丢失。
 */
export function useBeforeUnload(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [dirty])
}
