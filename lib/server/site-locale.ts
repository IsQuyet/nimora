import 'server-only'
import { cache } from 'react'
import { sql } from 'drizzle-orm'
import { normalizeLocalePreference, type LocalePreference } from '@/lib/i18n/locales'
import { getSharedDatabase } from './database'
import { isDatabaseConfigured } from './platform'

/** 按请求周期缓存读取数据库中的站点默认语言设置；未配置数据库或读取异常时安全回退为 'auto'。 */
export const getRequestSiteDefaultLocale = cache(async (): Promise<LocalePreference> => {
  if (!isDatabaseConfigured()) return 'auto'
  try {
    const database = await getSharedDatabase()
    const result = await database.execute(
      sql`select value->>'defaultLocale' as default_locale from site_settings where key = 'site' limit 1`,
    )
    const rows =
      result && typeof result === 'object' && 'rows' in result && Array.isArray(result.rows)
        ? (result.rows as Array<{ default_locale?: unknown }>)
        : []
    const raw = rows[0]?.default_locale ?? null
    return normalizeLocalePreference(raw)
  } catch {
    return 'auto'
  }
})
