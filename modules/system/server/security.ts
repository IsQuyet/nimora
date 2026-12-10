import 'server-only'
import { redirect } from 'next/navigation'
import { routes } from '@/lib/routes'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { isDatabaseConfigured, resolvePlatformEnvironment } from '@/lib/server/platform'
import { withAdmin } from '@/modules/auth/server/admin'
import { getAuthOptions, resetAuthInstance } from '@/modules/auth/server/auth'
import { getAuthSecretSource, hasEncryptionSecret } from '@/modules/auth/server/secret'
import { createUserControlStore } from '@/modules/auth/server/users'
import { hasConfiguredMediaStorage } from '@/modules/media/server/storage'
import type { SystemSecurityData } from '../model'
import { rotateLocalAuthSecretFile } from './reencrypt'

export async function getSystemSecurityData(database: AppDatabase): Promise<SystemSecurityData> {
  const platform = resolvePlatformEnvironment()
  const databaseConfigured = isDatabaseConfigured()
  const mediaStorageConfigured = await hasConfiguredMediaStorage(database).catch(() => false)
  const users = await createUserControlStore(database).listUsers()
  return {
    deployMode: platform.deployMode,
    providerLabel: platform.providerLabel,
    hasPersistentDisk: platform.hasPersistentDisk,
    databaseConfigured,
    mediaStorageConfigured,
    authConfigured: getAuthOptions() !== null,
    authSecretSource: getAuthSecretSource(),
    encryptionReady: hasEncryptionSecret(),
    users,
  }
}

export async function getAdminSystemSettingsPageData(): Promise<SystemSecurityData> {
  const result = await withAdmin(() => withDatabase(database => getSystemSecurityData(database)))
  if (!result.authorized) redirect(routes.login)
  return result.value
}

export async function rotateLocalAuthSecret(database: AppDatabase) {
  return rotateLocalAuthSecretFile(database, { resetAuth: resetAuthInstance })
}
