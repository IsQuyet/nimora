import type { Metadata } from 'next'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { getAdminHomepageData } from '@/modules/site/server/home'
import { HomeAdmin } from '@/modules/site/ui/home-admin'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.homepagePageTitle }
}

export default async function AdminSettingsHomepagePage() {
  const initial = await getAdminHomepageData()
  return <HomeAdmin initial={initial} />
}
