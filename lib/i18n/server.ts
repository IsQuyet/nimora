import 'server-only'
import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import { getRequestSiteDefaultLocale } from '@/lib/server/site-locale'
import {
  LOCALE_COOKIE_NAME,
  normalizeLocalePreference,
  resolveEffectiveLocale,
  type Locale,
  type LocalePreference,
} from './locales'

/**
 * 在请求周期内解析当前有效语言与偏好（优先 cookie，其次站点默认设置，再次 Accept-Language）。
 * 未显式传入 siteDefault 时自动读取站点数据库配置，避免 layout 与子页面/generateMetadata 出现双语撕裂。
 * 在非请求上下文（如部分单元测试）安全降级为 `'en'`。
 */
export const getRequestLocaleContext = cache(
  async (explicitSiteDefault?: LocalePreference): Promise<{ locale: Locale; preference: LocalePreference }> => {
    let cookieLocale: string | null = null
    let acceptLanguage: string | null = null
    let inRequestContext = true

    try {
      const [cookieStore, headerStore] = await Promise.all([cookies(), headers()])
      cookieLocale = cookieStore.get(LOCALE_COOKIE_NAME)?.value ?? null
      acceptLanguage = headerStore.get('accept-language')
    } catch {
      inRequestContext = false
    }

    const cookiePref = cookieLocale ? normalizeLocalePreference(cookieLocale) : null
    const needsSiteDefault = cookiePref === null || cookiePref === 'auto'
    const siteDefault =
      explicitSiteDefault ?? (needsSiteDefault ? await getRequestSiteDefaultLocale() : 'auto')

    if (!inRequestContext) {
      return resolveEffectiveLocale({ siteDefault })
    }

    return resolveEffectiveLocale({
      cookieLocale,
      siteDefault,
      acceptLanguage,
    })
  },
)

export async function getRequestLocale(explicitSiteDefault?: LocalePreference): Promise<Locale> {
  const { locale } = await getRequestLocaleContext(explicitSiteDefault)
  return locale
}
