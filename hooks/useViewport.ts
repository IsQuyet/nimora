'use client'

import { useSyncExternalStore } from 'react'
import { isDesktopViewport, MEDIA_QUERIES } from '@/lib/breakpoints'

function subscribeDesktopViewport(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  if (typeof window.matchMedia === 'function') {
    const query = window.matchMedia(MEDIA_QUERIES.desktop)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

/**
 * 响应式订阅当前是否处于桌面端视口（`>= md` / `52.5rem` / `840px`）。
 * 移动端判断一律取 `!useIsDesktop()`，避免用 `max-width` 单独取反引入亚像素缝隙。
 */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktopViewport, isDesktopViewport, () => true)
}
