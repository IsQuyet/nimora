import type { Metadata } from 'next'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { getAdminAccessControlPageData } from '@/modules/access/server/access'
import { AccessControlPanel } from '@/modules/access/ui/access-control-panel'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.accessPageTitle }
}

export default async function AdminSettingsAccessPage() {
  const initial = await getAdminAccessControlPageData()
  return <AccessControlPanel initial={initial} />
}
