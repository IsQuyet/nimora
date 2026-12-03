'use client'

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { MotionConfig } from 'motion/react'
import {
  DEFAULT_REDUCED_MOTION,
  REDUCED_MOTION_CHANGE_EVENT,
  REDUCED_MOTION_STORAGE_KEY,
  applyReducedMotionToDocument,
  readLocalReducedMotion,
  resolveReducedMotion,
  toMotionConfigMode,
  type ReducedMotionPreference,
} from '@/lib/motion-preference'

type MotionPreferenceContextValue = {
  preference: ReducedMotionPreference
  shouldReduceMotion: boolean
}

const MotionPreferenceContext = createContext<MotionPreferenceContextValue>({
  preference: DEFAULT_REDUCED_MOTION,
  shouldReduceMotion: false,
})

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

/**
 * 读取当前实时生效的减弱动效状态（响应访客三态切换与 OS 媒体查询实时变化）。
 * 用于补足 motion@11 `MotionConfig.reducedMotion` 在组件已挂载后不动态刷新 `VisualElement` 及不覆盖 `useSpring` 的限制。
 */
export function useReducedMotionPreference(): MotionPreferenceContextValue {
  return useContext(MotionPreferenceContext)
}

/**
 * 全站 Motion 配置提供器：将访客本地「减弱动效」偏好与 OS 媒体查询实时桥接到
 * Framer Motion `<MotionConfig>`、自定义 Motion 原语上下文与文档根节点。
 */
export function AppMotionProvider({ children }: { children: ReactNode }) {
  const [preference, setPreference] = useState<ReducedMotionPreference>(DEFAULT_REDUCED_MOTION)
  const [osReduced, setOsReduced] = useState(false)

  useEffect(() => {
    const syncPreference = () => {
      const stored = readLocalReducedMotion()
      setPreference(prev => (prev === stored ? prev : stored))
      applyReducedMotionToDocument(stored)
    }

    const mediaQuery =
      typeof window.matchMedia === 'function' ? window.matchMedia(REDUCED_MOTION_QUERY) : null
    const syncOs = () => {
      const matches = mediaQuery?.matches ?? false
      setOsReduced(prev => (prev === matches ? prev : matches))
    }

    syncPreference()
    syncOs()

    const onCustomChange = () => syncPreference()
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === REDUCED_MOTION_STORAGE_KEY) {
        syncPreference()
      }
    }

    window.addEventListener(REDUCED_MOTION_CHANGE_EVENT, onCustomChange)
    window.addEventListener('storage', onStorage)
    mediaQuery?.addEventListener('change', syncOs)
    return () => {
      window.removeEventListener(REDUCED_MOTION_CHANGE_EVENT, onCustomChange)
      window.removeEventListener('storage', onStorage)
      mediaQuery?.removeEventListener('change', syncOs)
    }
  }, [])

  const shouldReduceMotion = resolveReducedMotion(preference, osReduced)
  const contextValue = useMemo<MotionPreferenceContextValue>(
    () => ({ preference, shouldReduceMotion }),
    [preference, shouldReduceMotion],
  )

  return (
    <MotionPreferenceContext.Provider value={contextValue}>
      <MotionConfig
        reducedMotion={toMotionConfigMode(preference)}
        transition={shouldReduceMotion ? { duration: 0 } : undefined}
      >
        {children}
      </MotionConfig>
    </MotionPreferenceContext.Provider>
  )
}
