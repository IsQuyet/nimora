import type { Metadata } from 'next'
import { getAdminMediaStorageSettings } from '@/modules/media/server/admin'
import { StorageSettingsForm } from '@/modules/media/ui/storage-settings-form'

export const metadata: Metadata = { title: 'Storage settings' }

export default async function AdminSettingsStoragePage() {
  const initial = await getAdminMediaStorageSettings()
  return <StorageSettingsForm initial={initial} />
}
