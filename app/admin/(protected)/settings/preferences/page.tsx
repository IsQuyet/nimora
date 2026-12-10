import type { Metadata } from 'next'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { getAdminPreferencesPageData } from '@/modules/site/server/site'
import { PreferencesSettingsAdmin } from '@/modules/site/ui/preferences-settings-admin'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.preferencesPageTitle }
}

export default async function AdminSettingsPreferencesPage() {
  const preferences = await getAdminPreferencesPageData()
  return <PreferencesSettingsAdmin initial={preferences} />
}
