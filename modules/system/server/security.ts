import 'server-only'
import type { AppDatabase } from '@/lib/server/database'
import { resolvePlatformEnvironment } from '@/lib/server/platform'
import { resetAuthInstance } from '@/modules/auth/server/auth'
import { getAuthSecretSource, hasEncryptionSecret } from '@/modules/auth/server/secret'
import { createUserControlStore } from '@/modules/auth/server/users'
import type { SystemSecurityData } from '../model'
import { rotateLocalAuthSecretFile } from './reencrypt'

export async function getSystemSecurityData(database: AppDatabase): Promise<SystemSecurityData> {
  const platform = resolvePlatformEnvironment()
  const users = await createUserControlStore(database).listUsers()
  return {
    deployMode: platform.deployMode,
    hasPersistentDisk: platform.hasPersistentDisk,
    authSecretSource: getAuthSecretSource(),
    encryptionReady: hasEncryptionSecret(),
    users,
  }
}

export async function rotateLocalAuthSecret(database: AppDatabase) {
  return rotateLocalAuthSecretFile(database, { resetAuth: resetAuthInstance })
}
