import type { AuthSecretSource, ManagedUserSummary } from '@/modules/auth/model'

export type SystemSecurityData = {
  deployMode: 'self-hosted' | 'serverless'
  providerLabel: string
  hasPersistentDisk: boolean
  databaseConfigured: boolean
  mediaStorageConfigured: boolean
  authConfigured: boolean
  authSecretSource: AuthSecretSource
  encryptionReady: boolean
  users: ManagedUserSummary[]
}
