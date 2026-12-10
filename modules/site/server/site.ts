import 'server-only'
import { cache } from 'react'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { withAdmin } from '@/modules/auth/server/admin'
import { DEFAULT_PROFILE, DEFAULT_SITE } from '../data'
import type { SiteConfig, SiteInfo } from '../site-model'
import { createSiteStore, type SiteStore } from './site-store'

export type SiteShellData = {
  site: SiteInfo
  profileName: string
  databaseConfigured: boolean
}

export const getCachedSiteConfig = cache(async (): Promise<SiteConfig | null> => {
  await connection()
  if (!isDatabaseConfigured()) return null
  return withDatabase(database => createSiteStore(database).getConfig())
})

export const getSiteShell = cache(async (): Promise<SiteShellData> => {
  const config = await getCachedSiteConfig()
  if (!config) {
    return {
      site: DEFAULT_SITE,
      profileName: DEFAULT_PROFILE.name,
      databaseConfigured: false,
    }
  }

  return {
    site: config.site,
    profileName: config.profile.name,
    databaseConfigured: true,
  }
})

export function withAdminSiteStore<T>(operation: (store: SiteStore) => Promise<T> | T) {
  return withAdmin(() => withDatabase(database => operation(createSiteStore(database))))
}

export async function getAdminSiteData(): Promise<SiteConfig> {
  const result = await withAdminSiteStore(store => store.getConfig())
  if (!result.authorized) redirect(routes.login)
  return result.value
}
