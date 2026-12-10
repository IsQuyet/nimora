import 'server-only'
import { redirect } from 'next/navigation'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { withAdmin } from '@/modules/auth/server/admin'
import type { MediaStorageSettingsView } from '../model'
import { getMediaStorageSettingsView } from './credentials-storage'

export async function getAdminMediaStorageSettings(): Promise<MediaStorageSettingsView> {
  const result = await withAdmin(() =>
    withDatabase(database => getMediaStorageSettingsView(database)),
  )
  if (!result.authorized) redirect(routes.login)
  return result.value
}
