import 'server-only'
import { cache } from 'react'
import { cookies, headers } from 'next/headers'
import {
  LOCALE_COOKIE_NAME,
  resolveEffectiveLocale,
  type Locale,
  type LocalePreference,
} from './locales'

/**
 * 在请求周期内解析当前有效语言与偏好（优先 cookie，其次站点默认设置，再次 Accept-Language）。
 * 在非请求上下文（如部分单元测试）安全降级为 `'en'`。
 */
export const getRequestLocaleContext = cache(
  async (siteDefault: LocalePreference = 'auto'): Promise<{ locale: Locale; preference: LocalePreference }> => {
    try {
      const [cookieStore, headerStore] = await Promise.all([cookies(), headers()])
      const cookieLocale = cookieStore.get(LOCALE_COOKIE_NAME)?.value ?? null
      const acceptLanguage = headerStore.get('accept-language')
      return resolveEffectiveLocale({
        cookieLocale,
        siteDefault,
        acceptLanguage,
      })
    } catch {
      return resolveEffectiveLocale({ siteDefault })
    }
  },
)

export async function getRequestLocale(siteDefault: LocalePreference = 'auto'): Promise<Locale> {
  const { locale } = await getRequestLocaleContext(siteDefault)
  return locale
}
