import 'server-only'
import { cache } from 'react'
import { eq } from 'drizzle-orm'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import {
  LOCALE_COOKIE_NAME,
  normalizeLocalePreference,
  resolveEffectiveLocale,
  type Locale,
  type LocalePreference,
} from '@/lib/i18n/locales'
import { routes } from '@/lib/routes'
import { getSharedDatabase, withDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { withAdmin } from '@/modules/auth/server/admin'
import { DEFAULT_SITE_PREFERENCES, type SitePreferences } from '../model'
import { sitePreferences } from './schema'
import { createSitePreferencesStore, SITE_PREFERENCES_KEY } from './store'

/** 按请求周期缓存读取数据库中的站点默认语言设置（Drizzle 强类型查询）；未配置数据库或读取异常时安全回退为 'auto'。 */
export const getRequestSiteDefaultLocale = cache(async (): Promise<LocalePreference> => {
  if (!isDatabaseConfigured()) return 'auto'
  try {
    const database = await getSharedDatabase()
    const [row] = await database
      .select({ defaultLocale: sitePreferences.defaultLocale })
      .from(sitePreferences)
      .where(eq(sitePreferences.key, SITE_PREFERENCES_KEY))
      .limit(1)
    return normalizeLocalePreference(row?.defaultLocale ?? null)
  } catch {
    return 'auto'
  }
})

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

export const getCachedSitePreferences = cache(async (): Promise<SitePreferences> => {
  await connection()
  if (!isDatabaseConfigured()) return DEFAULT_SITE_PREFERENCES
  return withDatabase(database => createSitePreferencesStore(database).getPreferences())
})

export async function getAdminPreferencesPageData(): Promise<SitePreferences> {
  const result = await withAdmin(() =>
    withDatabase(database => createSitePreferencesStore(database).getPreferences()),
  )
  if (!result.authorized) redirect(routes.login)
  return result.value
}
