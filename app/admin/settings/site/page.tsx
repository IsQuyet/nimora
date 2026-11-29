import type { Metadata } from 'next'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { getAdminSiteData } from '@/modules/site/server/site'
import { SiteAdmin } from '@/modules/site/ui/site-admin'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.pageTitle }
}

export default async function AdminSettingsSitePage() {
  const { config, environment } = await getAdminSiteData()
  return <SiteAdmin initial={config} environment={environment} />
}
