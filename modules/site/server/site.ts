import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { withAdmin } from '@/modules/auth/server/admin'
import { DEFAULT_PROFILE, DEFAULT_SITE } from '../data'
import type { AdminHomeData } from '../home-model'
import { DEFAULT_SITE_PREFERENCES, type SiteConfig, type SiteInfo, type SitePreferences } from '../site-model'
import { createHomeStore } from './home-store'
import { createSitePreferencesStore } from './preferences-store'
import { createSiteStore, type SiteStore } from './site-store'

export type SiteShellData = {
  site: SiteInfo
  profileName: string
  preferences: SitePreferences
  databaseConfigured: boolean
}

export const getCachedSiteConfig = cache(async (): Promise<SiteConfig | null> => {
  await connection()
  if (!isDatabaseConfigured()) return null
  return withDatabase(database => createSiteStore(database).getConfig())
})

export const getCachedSitePreferences = cache(async (): Promise<SitePreferences> => {
  await connection()
  if (!isDatabaseConfigured()) return DEFAULT_SITE_PREFERENCES
  return withDatabase(database => createSitePreferencesStore(database).getPreferences())
})

export const getSiteShell = cache(async (): Promise<SiteShellData> => {
  await connection()
  if (!isDatabaseConfigured()) {
    return {
      site: DEFAULT_SITE,
      profileName: DEFAULT_PROFILE.name,
      preferences: DEFAULT_SITE_PREFERENCES,
      databaseConfigured: false,
    }
  }

  return withDatabase(async database => {
    const config = await createSiteStore(database).getConfig()
    const preferences = await createSitePreferencesStore(database).getPreferences()
    return {
      site: config.site,
      profileName: config.profile.name,
      preferences,
      databaseConfigured: true,
    }
  })
})

export function withAdminSiteStore<T>(operation: (store: SiteStore) => Promise<T> | T) {
  return withAdmin(() => withDatabase(database => operation(createSiteStore(database))))
}

export async function getAdminSiteData(): Promise<SiteConfig> {
  const result = await withAdminSiteStore(store => store.getConfig())
  if (!result.authorized) redirect(routes.login)
  return result.value
}

export async function getAdminSiteAndHomeData(): Promise<{
  siteConfig: SiteConfig
  homeData: AdminHomeData
}> {
  const result = await withAdmin(() =>
    withDatabase(async database => {
      const siteConfig = await createSiteStore(database).getConfig()
      const homeData = await createHomeStore(database).getAdminHomepage()
      return { siteConfig, homeData }
    }),
  )
  if (!result.authorized) redirect(routes.login)
  return result.value
}

export async function getAdminPreferencesPageData(): Promise<SitePreferences> {
  const result = await withAdmin(() =>
    withDatabase(database => createSitePreferencesStore(database).getPreferences()),
  )
  if (!result.authorized) redirect(routes.login)
  return result.value
}
