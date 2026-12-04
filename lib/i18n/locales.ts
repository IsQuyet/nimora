export const LOCALE_COOKIE_NAME = 'nimora_locale'
const LOCALE_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60
export const SUPPORTED_LOCALES = ['en', 'zh'] as const
export const SITE_LOCALE_PREFERENCES = ['auto', ...SUPPORTED_LOCALES] as const

export type Locale = (typeof SUPPORTED_LOCALES)[number]
export type LocalePreference = (typeof SITE_LOCALE_PREFERENCES)[number]

export type LocaleMeta = {
  intlTag: string
  nativeLabel: string
  acceptPrefixes: readonly string[]
  agentReplyRule: string
}

/** 集中维护各受支持语言的地域格式化标签、浏览器匹配前缀与助手回复指令；扩展新语言只需在此增补一项。 */
export const LOCALE_META = {
  en: {
    intlTag: 'en',
    nativeLabel: 'English',
    acceptPrefixes: ['en'],
    agentReplyRule:
      'Keep replies concise, structured, and respond in English by default unless the user writes in another language.',
  },
  zh: {
    intlTag: 'zh-CN',
    nativeLabel: '简体中文',
    acceptPrefixes: ['zh'],
    agentReplyRule:
      '回答尽量结构化、克制精炼，默认使用中文（保留专业英文术语），若对方使用其他语言则跟随对方语言。',
  },
} as const satisfies Record<Locale, LocaleMeta>

function matchSupportedLocale(tag: string): Locale | null {
  for (const locale of SUPPORTED_LOCALES) {
    const prefixes = LOCALE_META[locale].acceptPrefixes
    if (prefixes.some(prefix => tag === prefix || tag.startsWith(`${prefix}-`))) {
      return locale
    }
  }
  return null
}

function isSupportedLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value)
}

export function normalizeLocale(value: unknown): Locale | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  return normalized ? matchSupportedLocale(normalized) : null
}

export function normalizeLocalePreference(value: unknown): LocalePreference {
  if (value === 'auto' || isSupportedLocale(value)) return value
  return 'auto'
}

/** 在浏览器端直接写入或清除语言偏好 Cookie，配合单次 `router.refresh()` 避免 Server Action 二次往返。 */
export function writeLocalePreferenceCookie(preference: LocalePreference) {
  if (typeof document === 'undefined') return
  const normalized = normalizeLocalePreference(preference)
  if (normalized === 'auto') {
    document.cookie = `${LOCALE_COOKIE_NAME}=; path=/; max-age=0; samesite=lax`
    return
  }
  document.cookie = `${LOCALE_COOKIE_NAME}=${normalized}; path=/; max-age=${LOCALE_COOKIE_MAX_AGE_SECONDS}; samesite=lax`
}

export function resolveLocaleFromAcceptLanguage(header: string | null | undefined): Locale {
  if (!header) return 'en'
  for (const part of header.split(',')) {
    const tag = part.split(';')[0]?.trim().toLowerCase()
    if (!tag) continue
    const matched = matchSupportedLocale(tag)
    if (matched) return matched
  }
  return 'en'
}

export function resolveEffectiveLocale(options: {
  cookieLocale?: string | null
  siteDefault?: LocalePreference | null
  acceptLanguage?: string | null
}): { locale: Locale; preference: LocalePreference } {
  const cookiePref = options.cookieLocale ? normalizeLocalePreference(options.cookieLocale) : null
  const preference: LocalePreference = cookiePref ?? options.siteDefault ?? 'auto'

  if (isSupportedLocale(preference)) {
    return { locale: preference, preference }
  }
  if (isSupportedLocale(options.siteDefault)) {
    return { locale: options.siteDefault, preference }
  }
  return {
    locale: resolveLocaleFromAcceptLanguage(options.acceptLanguage),
    preference,
  }
}

export function formatDate(
  value: string | Date,
  locale: Locale,
  style: 'short' | 'medium' | 'long' = 'medium',
): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : ''
  return new Intl.DateTimeFormat(LOCALE_META[locale].intlTag, {
    dateStyle: style,
    timeZone: 'UTC',
  }).format(date)
}

export function formatDateTime(value: string | Date, locale: Locale): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : ''
  return new Intl.DateTimeFormat(LOCALE_META[locale].intlTag, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(date)
}

export function formatYearMonth(value: string | Date, locale: Locale): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : ''
  return new Intl.DateTimeFormat(LOCALE_META[locale].intlTag, {
    year: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date)
}
