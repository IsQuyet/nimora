import type { Metadata } from 'next'
import { getMessages } from '@/lib/i18n'
import { getAdminPreferencesPageData, getRequestLocale } from '@/modules/preferences/server/locale'
import { PreferencesSettingsAdmin } from '@/modules/preferences/ui/preferences-settings-admin'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.preferencesPageTitle }
}

export default async function AdminSettingsPreferencesPage() {
  const preferences = await getAdminPreferencesPageData()
  return <PreferencesSettingsAdmin initial={preferences} />
}
