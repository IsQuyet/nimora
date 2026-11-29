export const LOCALE_COOKIE_NAME = 'nimora_locale'
export const SUPPORTED_LOCALES = ['en', 'zh'] as const
export const SITE_LOCALE_PREFERENCES = ['auto', 'en', 'zh'] as const

export type Locale = (typeof SUPPORTED_LOCALES)[number]
export type LocalePreference = (typeof SITE_LOCALE_PREFERENCES)[number]

export function normalizeLocale(value: unknown): Locale | null {
  if (typeof value !== 'string') return null
  const normalized = value.trim().toLowerCase()
  if (normalized === 'en' || normalized.startsWith('en-')) return 'en'
  if (normalized === 'zh' || normalized.startsWith('zh-')) return 'zh'
  return null
}

export function normalizeLocalePreference(value: unknown): LocalePreference {
  if (value === 'en' || value === 'zh' || value === 'auto') return value
  return 'auto'
}

export function resolveLocaleFromAcceptLanguage(header: string | null | undefined): Locale {
  if (!header) return 'en'
  for (const part of header.split(',')) {
    const tag = part.split(';')[0]?.trim().toLowerCase()
    if (!tag) continue
    if (tag === 'zh' || tag.startsWith('zh-')) return 'zh'
    if (tag === 'en' || tag.startsWith('en-')) return 'en'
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

  if (preference === 'en' || preference === 'zh') {
    return { locale: preference, preference }
  }
  if (options.siteDefault === 'en' || options.siteDefault === 'zh') {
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
  const tag = locale === 'zh' ? 'zh-CN' : 'en'
  return new Intl.DateTimeFormat(tag, { dateStyle: style, timeZone: 'UTC' }).format(date)
}

export function formatDateTime(value: string | Date, locale: Locale): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return typeof value === 'string' ? value : ''
  const tag = locale === 'zh' ? 'zh-CN' : 'en'
  return new Intl.DateTimeFormat(tag, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(date)
}
