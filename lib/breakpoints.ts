/**
 * 全站视口断点与指针能力单一事实源，与 `app/globals.css` 的 Google Material Design 3
 * 窗口尺寸等级（Window Size Classes：600 / 840 / 1200 / 1600）严格保持 1:1 对齐。
 *
 * 约定：
 * - 所有 JS 视口判断一律从此处或 `@/hooks/useViewport` 导入，禁止在业务组件内手写 `matchMedia` 尺寸断点；
 * - 全站唯一的“移动端 ↔ 桌面端”结构分水岭为 `md`（`52.5rem` = `840px`），移动端严格等于 `!isDesktopViewport()`。
 */
export const BREAKPOINTS = {
  /** Medium（平板竖屏）：37.5rem */
  sm: 600,
  /** Expanded（桌面/平板横屏，全站移动 ↔ 桌面分水岭）：52.5rem */
  md: 840,
  /** Large（画布最大宽度）：75rem */
  lg: 1200,
  /** Extra-large（超宽屏）：100rem */
  xl: 1600,
} as const

export const MEDIA_QUERIES = {
  /** `>= md`（52.5rem / 840px）：全站统一桌面端判定 */
  desktop: '(min-width: 52.5rem)',
  /** 具备悬停能力的精确指针（鼠标/触控板） */
  finePointer: '(hover: hover) and (pointer: fine)',
  /** 粗指针输入设备（手机/平板触屏） */
  coarsePointer: '(pointer: coarse)',
} as const

/** 当前是否处于桌面端视口（`>= md` / `52.5rem`）。服务端渲染默认返回 `true`。 */
export function isDesktopViewport(): boolean {
  if (typeof window === 'undefined') return true
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(MEDIA_QUERIES.desktop).matches
  }
  return window.innerWidth >= BREAKPOINTS.md
}

/** 当前是否具备精确鼠标悬停能力。 */
export function hasFinePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia(MEDIA_QUERIES.finePointer).matches
}

/** 当前是否为紧凑视口（`< md`）或触屏粗指针环境。 */
export function isCompactTouchViewport(): boolean {
  if (typeof window === 'undefined') return false
  if (!isDesktopViewport()) return true
  if (typeof window.matchMedia === 'function') {
    return window.matchMedia(MEDIA_QUERIES.coarsePointer).matches
  }
  return false
}
