import 'server-only'
import { redirect } from 'next/navigation'
import { routes } from '@/lib/routes'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { withAdmin } from '@/modules/auth/server/admin'
import { createUserControlStore } from '@/modules/auth/server/users'
import type { AccessControlPageData } from '../model'

export async function getAccessControlData(database: AppDatabase): Promise<AccessControlPageData> {
  const users = await createUserControlStore(database).listUsers()
  return { users }
}

export async function getAdminAccessControlPageData(): Promise<AccessControlPageData> {
  const result = await withAdmin(() => withDatabase(database => getAccessControlData(database)))
  if (!result.authorized) redirect(routes.login)
  return result.value
}
