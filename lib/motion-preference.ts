export type ReducedMotionPreference = 'system' | 'reduce' | 'normal'

export const REDUCED_MOTION_STORAGE_KEY = 'nimora-reduced-motion'
export const REDUCED_MOTION_CHANGE_EVENT = 'nimora-reduced-motion-change'
export const DEFAULT_REDUCED_MOTION: ReducedMotionPreference = 'system'

export function normalizeReducedMotion(input: unknown): ReducedMotionPreference {
  if (input === 'reduce' || input === 'normal' || input === 'system') return input
  return DEFAULT_REDUCED_MOTION
}

export function toMotionConfigMode(pref: ReducedMotionPreference): 'user' | 'always' | 'never' {
  if (pref === 'reduce') return 'always'
  if (pref === 'normal') return 'never'
  return 'user'
}

export function resolveReducedMotion(
  pref: ReducedMotionPreference,
  osPrefersReduced: boolean,
): boolean {
  if (pref === 'reduce') return true
  if (pref === 'normal') return false
  return osPrefersReduced
}

export function readLocalReducedMotion(): ReducedMotionPreference {
  if (typeof window === 'undefined') return DEFAULT_REDUCED_MOTION
  try {
    return normalizeReducedMotion(window.localStorage.getItem(REDUCED_MOTION_STORAGE_KEY))
  } catch {
    return DEFAULT_REDUCED_MOTION
  }
}

export function applyReducedMotionToDocument(pref: ReducedMotionPreference): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (pref === 'system') {
    delete root.dataset.reducedMotion
  } else {
    root.dataset.reducedMotion = pref
  }
}

export function saveLocalReducedMotion(pref: ReducedMotionPreference): void {
  const normalized = normalizeReducedMotion(pref)
  if (typeof window === 'undefined') return
  try {
    if (normalized === 'system') {
      window.localStorage.removeItem(REDUCED_MOTION_STORAGE_KEY)
    } else {
      window.localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, normalized)
    }
  } catch {
    // 隐私模式或存储受限时仍即时应用到当前文档。
  }
  applyReducedMotionToDocument(normalized)
  window.dispatchEvent(new CustomEvent(REDUCED_MOTION_CHANGE_EVENT, { detail: normalized }))
}

/**
 * 注入 `<head>` 的首帧同步初始化脚本：在首次绘制前恢复访客本地减弱动效偏好，避免水合前后动画闪烁。
 */
export function buildReducedMotionInitScript(): string {
  return `(function(){try{var d=document.documentElement,v=localStorage.getItem(${JSON.stringify(REDUCED_MOTION_STORAGE_KEY)});if(v==='reduce'||v==='normal'){d.dataset.reducedMotion=v}else{delete d.dataset.reducedMotion}}catch(e){}})();`
}
