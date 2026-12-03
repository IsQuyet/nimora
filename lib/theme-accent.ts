import { z } from 'zod'

/**
 * 全站强调色偏好（三层覆盖：项目默认兜底 → 站长全站默认 → 任意访客本地覆盖）：
 * - `neutral`：纯中性纸墨黑白灰（Chroma = 0）；
 * - `hue`：基于 OKLCH 恒定感知亮度的克制品牌强调色（0–360°）。
 */
export type AccentTheme =
  | { mode: 'neutral'; hue?: number }
  | { mode: 'hue'; hue: number }

export const ACCENT_STORAGE_KEY = 'nimora-accent'
export const ACCENT_CHANGE_EVENT = 'nimora-accent-change'
export const DEFAULT_BRAND_HUE = 205
export const DEFAULT_PROJECT_ACCENT: AccentTheme = { mode: 'hue', hue: DEFAULT_BRAND_HUE }

export function normalizeAccentHue(hue: number): number {
  if (!Number.isFinite(hue)) return DEFAULT_BRAND_HUE
  const rounded = Math.round(hue)
  if (rounded < 0) return 0
  if (rounded > 360) return 360
  return rounded
}

export const accentThemeSchema = z.discriminatedUnion('mode', [
  z
    .object({
      mode: z.literal('neutral'),
      hue: z.number().finite().min(0).max(360).transform(normalizeAccentHue).optional(),
    })
    .strict(),
  z
    .object({
      mode: z.literal('hue'),
      hue: z.number().finite().min(0).max(360).transform(normalizeAccentHue),
    })
    .strict(),
])

export function normalizeAccentTheme(input: unknown): AccentTheme {
  const parsed = accentThemeSchema.safeParse(input)
  return parsed.success ? parsed.data : DEFAULT_PROJECT_ACCENT
}

export function isSameAccentTheme(a: AccentTheme, b: AccentTheme): boolean {
  if (a.mode !== b.mode) return false
  if (a.mode === 'neutral' && b.mode === 'neutral') return true
  return a.mode === 'hue' && b.mode === 'hue' && a.hue === b.hue
}

export function serializeAccentTheme(accent: AccentTheme): string {
  if (accent.mode === 'neutral') {
    return accent.hue === undefined
      ? JSON.stringify({ mode: 'neutral' })
      : JSON.stringify({ mode: 'neutral', hue: normalizeAccentHue(accent.hue) })
  }
  return JSON.stringify({ mode: 'hue', hue: normalizeAccentHue(accent.hue) })
}

/** 解析浏览器 localStorage 中的访客个人覆盖；不存在或损坏时返回 null（表示跟随站点默认）。 */
export function parseStoredAccent(raw: string | null | undefined): AccentTheme | null {
  if (!raw) return null
  try {
    const parsed = accentThemeSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function readLocalAccentOverride(): AccentTheme | null {
  if (typeof window === 'undefined') return null
  try {
    return parseStoredAccent(window.localStorage.getItem(ACCENT_STORAGE_KEY))
  } catch {
    return null
  }
}

export function applyAccentToDocument(accent: AccentTheme): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (accent.mode === 'hue') {
    root.dataset.accent = 'hue'
    root.style.setProperty('--accent-hue', String(normalizeAccentHue(accent.hue)))
  } else {
    delete root.dataset.accent
    root.style.removeProperty('--accent-hue')
  }
}

export function saveLocalAccentOverride(accent: AccentTheme | null, siteDefault: AccentTheme): void {
  if (typeof window === 'undefined') return
  try {
    if (accent === null) {
      window.localStorage.removeItem(ACCENT_STORAGE_KEY)
    } else {
      window.localStorage.setItem(ACCENT_STORAGE_KEY, serializeAccentTheme(accent))
    }
  } catch {
    // 隐私模式或存储受限时仍即时更新内存与 DOM。
  }
  const effective = accent ?? siteDefault
  applyAccentToDocument(effective)
  window.dispatchEvent(new CustomEvent(ACCENT_CHANGE_EVENT, { detail: { override: accent, effective } }))
}

/**
 * 生成注入 `<head>` 的首帧同步初始化脚本：在浏览器首次绘制前读取 `localStorage` 覆盖站点默认，
 * 避免水合前后出现强调色闪烁（0 FOUC）。仅包含固定白名单字段，无任何外部字符串拼接风险。
 */
export function buildAccentInitScript(siteDefault: AccentTheme): string {
  const safeDefault = normalizeAccentTheme(siteDefault)
  const fallbackMode = safeDefault.mode === 'hue' ? 'hue' : 'neutral'
  const fallbackHue = safeDefault.mode === 'hue' ? safeDefault.hue : DEFAULT_BRAND_HUE
  return `(function(){try{var d=document.documentElement,k=${JSON.stringify(ACCENT_STORAGE_KEY)},raw=localStorage.getItem(k),m=${JSON.stringify(fallbackMode)},h=${fallbackHue};if(raw){var p=JSON.parse(raw);if(p&&p.mode==='neutral'){m='neutral'}else if(p&&p.mode==='hue'&&typeof p.hue==='number'&&isFinite(p.hue)){m='hue';h=Math.min(360,Math.max(0,Math.round(p.hue)))}}if(m==='hue'){d.dataset.accent='hue';d.style.setProperty('--accent-hue',String(h))}else{delete d.dataset.accent;d.style.removeProperty('--accent-hue')}}catch(e){}})();`
}
