'use client'

import { useSyncExternalStore } from 'react'
import { isDesktopViewport, MEDIA_QUERIES } from '@/lib/breakpoints'

/** 过滤移动浏览器地址栏显隐产生的 40–60px 视口波动，仅识别真实屏幕软键盘（通常 >= 200px）。 */
const VIRTUAL_KEYBOARD_THRESHOLD_PX = 80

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

function getVirtualKeyboardOffsetSnapshot(): number {
  if (typeof window === 'undefined' || !window.visualViewport) return 0
  const vv = window.visualViewport
  const occluded = Math.max(0, Math.round(window.innerHeight - (vv.offsetTop + vv.height)))
  return occluded >= VIRTUAL_KEYBOARD_THRESHOLD_PX ? occluded : 0
}

function subscribeVirtualKeyboardOffset(onChange: () => void): () => void {
  if (typeof window === 'undefined' || !window.visualViewport) return () => {}
  const vv = window.visualViewport
  vv.addEventListener('resize', onChange)
  vv.addEventListener('scroll', onChange)
  return () => {
    vv.removeEventListener('resize', onChange)
    vv.removeEventListener('scroll', onChange)
  }
}

/**
 * 响应式订阅当前是否处于桌面端视口（`>= md` / `52.5rem` / `840px`）。
 * 移动端判断一律取 `!useIsDesktop()`，避免用 `max-width` 单独取反引入亚像素缝隙。
 */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeDesktopViewport, isDesktopViewport, () => true)
}

/**
 * 响应式订阅移动设备屏幕软键盘遮挡高度（px）；无软键盘时返回 `0`。
 * 由 `FloatingDock` 与 `MobileKeyboardToolbar` 共享，确保两者对软键盘弹起/收起保持同帧一致。
 */
export function useVirtualKeyboardOffset(): number {
  return useSyncExternalStore(
    subscribeVirtualKeyboardOffset,
    getVirtualKeyboardOffsetSnapshot,
    () => 0,
  )
}
