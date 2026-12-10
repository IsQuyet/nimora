import type { Metadata } from 'next'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { getAdminSystemSettingsPageData } from '@/modules/system/server/security'
import { SystemSecurityPanel } from '@/modules/system/ui/system-security-panel'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.systemPageTitle }
}

export default async function AdminSettingsSystemPage() {
  const initial = await getAdminSystemSettingsPageData()
  return <SystemSecurityPanel initial={initial} />
}
