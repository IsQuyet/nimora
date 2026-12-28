import { expect, it, vi } from 'vitest'
import * as database from '@/lib/server/database'
import { saveCommentWebhookSettingsAction } from '@/modules/comments/server/actions/webhook'
import { deleteLlmProviderAction, saveLlmProviderAction } from '@/modules/llm/server/actions/providers'
import { saveMediaStorageSettingsAction } from '@/modules/media/server/actions/storage'
import { createTestAdminSession } from './admin-session'
import { startSharedTestDatabase } from './pglite-db'

vi.mock('@/modules/auth/server/auth', () => ({ getAdminSession: async () => createTestAdminSession() }))
vi.mock('@/modules/preferences/server/locale', () => ({ getRequestLocale: async () => 'zh' }))

function submit(input: 'valid' | 'invalid') {
  const valid = input === 'valid'
  return Promise.all([
    deleteLlmProviderAction(valid ? '11111111-1111-4111-8111-111111111111' : 'not-a-valid-uuid'),
    saveLlmProviderAction({
      name: valid ? 'Test provider' : '',
      protocol: 'openai-chat',
      baseUrl: 'https://example.test/v1',
      apiKey: 'test-key',
      enabled: true,
    }),
    saveMediaStorageSettingsAction({
      mode: 's3',
      bucket: valid ? 'test-bucket' : '',
      region: 'auto',
      endpoint: 'https://storage.example.test',
      accessKeyId: 'test-key',
      secretAccessKey: 'test-secret',
      keyPrefix: 'media',
      forcePathStyle: false,
    }),
    saveCommentWebhookSettingsAction({
      enabled: true,
      webhookUrl: valid ? 'https://example.test/webhook' : 'not-a-url',
    }),
  ])
}

it('凭据 Action 区分输入错误与内部故障，不向客户端返回验证器或数据库异常', async () => {
  const shared = await startSharedTestDatabase()
  try {
    vi.stubEnv('DATABASE_URL', shared.url)
    const invalidResults = await submit('invalid')
    const databaseFailure = 'database-internal-error-sentinel'
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(database, 'withDatabase').mockRejectedValue(new Error(databaseFailure))
    const failedResults = await submit('valid')
    for (const [index, invalid] of invalidResults.entries()) {
      const failed = failedResults[index]
      expect(invalid).toMatchObject({ status: 'error', message: expect.stringMatching(/\S/) })
      expect(failed).toMatchObject({ status: 'error', message: expect.stringMatching(/\S/) })
      if (invalid.status === 'error' && failed.status === 'error') {
        expect(invalid.message).not.toBe(failed.message)
        expect(() => JSON.parse(invalid.message)).toThrow()
      }
      expect(JSON.stringify(failed)).not.toContain(databaseFailure)
    }
  } finally {
    vi.unstubAllEnvs()
    await shared.close()
  }
})
