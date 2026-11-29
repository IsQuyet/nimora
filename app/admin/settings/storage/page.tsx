import type { Metadata } from 'next'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { getAdminMediaStorageSettings } from '@/modules/media/server/admin'
import { StorageSettingsForm } from '@/modules/media/ui/storage-settings-form'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).siteSettings.storagePageTitle }
}

export default async function AdminSettingsStoragePage() {
  const initial = await getAdminMediaStorageSettings()
  return <StorageSettingsForm initial={initial} />
}
