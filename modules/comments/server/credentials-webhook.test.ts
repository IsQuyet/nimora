// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDatabaseConnections, type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'

vi.mock('server-only', () => ({}))

import {
  dispatchPendingCommentWebhook,
  getCommentWebhookSettingsView,
  saveCommentWebhookSettings,
  testCommentWebhook,
} from './credentials-webhook'

const TEST_SECRET = 'test-webhook-master-secret-32-bytes-minimum'

describe('新评论可选 Webhook 通知', () => {
  let shared: SharedTestDatabase
  let db: ManagedDatabase

  beforeAll(async () => {
    shared = await startSharedTestDatabase()
  })

  beforeEach(async () => {
    await shared.reset()
    db = await shared.open()
  })

  afterEach(async () => {
    await db.close()
    await closeDatabaseConnections()
  })

  afterAll(async () => {
    await shared.close()
  })

  it('默认未配置时不发请求；保存后密文落库并脱敏展示，不回显完整 URL', async () => {
    const initial = await getCommentWebhookSettingsView(db)
    expect(initial.enabled).toBe(false)
    expect(initial.hasWebhookUrl).toBe(false)

    const fetchMock = vi.fn()
    const skipped = await dispatchPendingCommentWebhook(
      db,
      {
        commentId: 'c1',
        postId: 'p1',
        authorName: 'Alice',
        body: 'Hello world',
        createdAt: '2026-12-02T00:00:00.000Z',
      },
      { fetchImpl: fetchMock as unknown as typeof fetch, masterSecret: TEST_SECRET },
    )
    expect(skipped).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()

    const saved = await saveCommentWebhookSettings(
      db,
      { enabled: true, webhookUrl: 'https://hooks.example.com/secret-token-9876' },
      TEST_SECRET,
    )
    expect(saved.enabled).toBe(true)
    expect(saved.hasWebhookUrl).toBe(true)
    expect(saved.webhookUrlMask).toContain('https://hooks.example.com')
    expect(saved.webhookUrlMask).not.toContain('secret-token')

    fetchMock.mockResolvedValue({ ok: true, status: 200 })
    const sent = await dispatchPendingCommentWebhook(
      db,
      {
        commentId: 'c2',
        postId: 'p1',
        authorName: 'Bob',
        body: 'Pending review comment body',
        createdAt: '2026-12-02T00:01:00.000Z',
      },
      { fetchImpl: fetchMock as unknown as typeof fetch, masterSecret: TEST_SECRET },
    )
    expect(sent).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://hooks.example.com/secret-token-9876')

    const ping = await testCommentWebhook(
      db,
      {},
      { fetchImpl: fetchMock as unknown as typeof fetch, masterSecret: TEST_SECRET },
    )
    expect(ping.ok).toBe(true)
  })

  it('未填写 URL 时拒绝开启通知', async () => {
    await expect(
      saveCommentWebhookSettings(db, { enabled: true }, TEST_SECRET),
    ).rejects.toThrow()
  })
})
