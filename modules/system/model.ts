import type {
  AgentModelConfig,
  AgentProviderPublic,
} from '@/modules/agent/model'
import type {
  AuthSecretSource,
} from '@/modules/auth/model'
import type { CommentWebhookSettingsView } from '@/modules/comments/model'
import type { MediaStorageSettingsView } from '@/modules/media/model'

export type SystemSecurityData = {
  deployMode: 'self-hosted' | 'serverless'
  providerLabel: string
  hasPersistentDisk: boolean
  databaseConfigured: boolean
  mediaStorageConfigured: boolean
  authConfigured: boolean
  authSecretSource: AuthSecretSource
  encryptionReady: boolean
  providers?: AgentProviderPublic[]
  models?: AgentModelConfig[]
  storageSettings?: MediaStorageSettingsView
  webhookSettings?: CommentWebhookSettingsView
}

export type BootstrapSeedState = {
  coreSeededAt: string | null
  gallerySeededAt: string | null
}
