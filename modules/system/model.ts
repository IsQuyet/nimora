import type { AuthSecretSource, ManagedUserSummary } from '@/modules/auth/model'

export type SystemSecurityData = {
  deployMode: 'self-hosted' | 'serverless'
  hasPersistentDisk: boolean
  authSecretSource: AuthSecretSource
  encryptionReady: boolean
  users: ManagedUserSummary[]
}
