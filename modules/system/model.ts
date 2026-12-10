import type { AuthSecretSource } from '@/modules/auth/model'

export type SystemSecurityData = {
  deployMode: 'self-hosted' | 'serverless'
  providerLabel: string
  hasPersistentDisk: boolean
  databaseConfigured: boolean
  mediaStorageConfigured: boolean
  authConfigured: boolean
  authSecretSource: AuthSecretSource
  encryptionReady: boolean
}

export type BootstrapSeedState = {
  coreSeededAt: string | null
  gallerySeededAt: string | null
}
