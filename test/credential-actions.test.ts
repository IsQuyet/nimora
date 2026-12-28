import { expect, it, vi } from 'vitest'
import { getMessages } from '@/lib/i18n'
import * as database from '@/lib/server/database'
import { saveCommentWebhookSettingsAction } from '@/modules/comments/server/actions/webhook'
import { deleteLlmProviderAction, saveLlmProviderAction } from '@/modules/llm/server/actions/providers'
import { saveMediaStorageSettingsAction } from '@/modules/media/server/actions/storage'
import { createTestAdminSession } from './admin-session'
import { startSharedTestDatabase } from './pglite-db'

vi.mock('@/modules/auth/server/auth', () => ({ getAdminSession: async () => createTestAdminSession() }))
vi.mock('@/modules/preferences/server/locale', () => ({ getRequestLocale: async () => 'zh' }))

it('凭据 Action 区分输入错误与内部故障，不向客户端返回验证器或数据库异常', async () => {
  const shared = await startSharedTestDatabase()
  const retry = getMessages('zh').common.tryAgain
  try {
    vi.stubEnv('DATABASE_URL', shared.url)
    const invalidResults = await Promise.all([
      deleteLlmProviderAction('not-a-valid-uuid'),
      saveLlmProviderAction({
        name: '',
        protocol: 'openai-chat',
        baseUrl: '',
        apiKey: '',
        enabled: true,
      }),
      saveMediaStorageSettingsAction({
        mode: 's3',
        bucket: '',
        region: 'auto',
        endpoint: '',
        accessKeyId: '',
        keyPrefix: 'media',
        forcePathStyle: false,
      }),
      saveCommentWebhookSettingsAction({
        enabled: true,
        webhookUrl: 'not-a-url',
      }),
    ])
    for (const result of invalidResults) {
      expect(result.status).toBe('error')
      if (result.status === 'error') {
        expect(result.message.trim()).not.toBe('')
        expect(result.message).not.toBe(retry)
        expect(() => JSON.parse(result.message)).toThrow()
      }
    }

    const databaseFailure = 'database-internal-error-sentinel'
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(database, 'withDatabase').mockRejectedValue(new Error(databaseFailure))
    const failedResults = await Promise.all([
      deleteLlmProviderAction('11111111-1111-4111-8111-111111111111'),
      saveLlmProviderAction({
        name: 'Test provider',
        protocol: 'openai-chat',
        baseUrl: 'https://example.test/v1',
        apiKey: 'test-key',
        enabled: true,
      }),
      saveMediaStorageSettingsAction({
        mode: 's3',
        bucket: 'test-bucket',
        region: 'auto',
        endpoint: 'https://storage.example.test',
        accessKeyId: 'test-key',
        secretAccessKey: 'test-secret',
        keyPrefix: 'media',
        forcePathStyle: false,
      }),
      saveCommentWebhookSettingsAction({
        enabled: true,
        webhookUrl: 'https://example.test/webhook',
      }),
    ])
    for (const result of failedResults) {
      expect(result).toMatchObject({ status: 'error', message: retry })
      expect(JSON.stringify(result)).not.toContain(databaseFailure)
    }
  } finally {
    vi.unstubAllEnvs()
    await shared.close()
  }
})
