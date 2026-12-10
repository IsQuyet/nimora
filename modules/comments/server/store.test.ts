// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDatabaseConnections, type ManagedDatabase } from '@/lib/server/database'
import { account, user } from '@/modules/auth/server/schema'
import { createUserControlStore } from '@/modules/auth/server/users'
import { createWritingStore } from '@/modules/posts/server/writing-store'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import {
  dispatchPendingCommentWebhook,
  getCommentWebhookSettingsView,
  saveCommentWebhookSettings,
  testCommentWebhook,
} from './credentials-webhook'
import { createCommentStore } from './store'

vi.mock('server-only', () => ({}))

const TEST_WEBHOOK_SECRET = 'test-webhook-master-secret-32-bytes-minimum'

let shared: SharedTestDatabase
let db: ManagedDatabase

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  vi.stubEnv('ADMIN_GITHUB_ID', 'admin-gh-1')
  db = await shared.open()
})

afterEach(async () => {
  await db?.close()
  await closeDatabaseConnections()
  vi.unstubAllEnvs()
})

afterAll(async () => {
  await shared?.close()
})

async function seedUser(id: string, githubId?: string) {
  const now = new Date('2026-11-29T10:00:00.000Z')
  await db.insert(user).values({
    id,
    name: `User ${id}`,
    email: `${id}@example.com`,
    emailVerified: true,
    image: null,
    createdAt: now,
    updatedAt: now,
  })
  if (githubId) {
    await db.insert(account).values({
      id: `acc-${id}`,
      accountId: githubId,
      providerId: 'github',
      userId: id,
      createdAt: now,
      updatedAt: now,
    })
  }
  return id
}

async function seedPublishedPost() {
  const postId = randomUUID()
  const result = await createWritingStore(db).write({
    postId,
    operationId: randomUUID(),
    expectedRevisionId: null,
    intent: 'publish',
    content: { title: 'Commentable Post', description: 'Desc', body: 'Hello world' },
  })
  if (result.status !== 'success') throw new Error('Failed to seed published post')
  return postId
}

describe('原生纯文本评论仓储（modules/comments/server/store.ts）', () => {
  it('默认仅作者本人与管理员可见（pending），精选后全员可见，隐藏后均不可见并阻止孤儿回复泄露', async () => {
    const store = createCommentStore(db)
    const adminId = await seedUser('admin-1', 'admin-gh-1')
    const aliceId = await seedUser('alice', 'gh-alice')
    const bobId = await seedUser('bob', 'gh-bob')
    const postId = await seedPublishedPost()
    const t0 = new Date('2026-11-29T10:00:00.000Z')

    // Alice 发表一级评论 -> 默认 pending
    const created = await store.createComment({
      postId,
      userId: aliceId,
      body: 'Alice 的第一条留言',
      now: t0,
    })
    expect(created.status).toBe('created')
    if (created.status !== 'created') throw new Error('Expected created')
    expect(created.comment.status).toBe('pending')

    // 访客与 Bob 看不到 Alice 的 pending 评论；Alice 本人与管理员可以看到
    expect(await store.listVisibleForPost(postId)).toHaveLength(0)
    expect(await store.listVisibleForPost(postId, { userId: bobId })).toHaveLength(0)
    expect(await store.listVisibleForPost(postId, { userId: aliceId })).toHaveLength(1)
    expect(await store.listVisibleForPost(postId, { userId: adminId, isAdmin: true })).toHaveLength(1)

    // 管理员精选为 published 后全员可见
    const pub = await store.moderateComment({ id: created.comment.id, status: 'published' })
    expect(pub).toMatchObject({ status: 'updated', statusValue: 'published' })
    expect(await store.listVisibleForPost(postId)).toHaveLength(1)

    // Bob 回复已公开的评论 -> Bob 的回复默认为 pending（仅 Bob 与管理员可见）
    const reply = await store.createComment({
      postId,
      userId: bobId,
      parentId: created.comment.id,
      body: 'Bob 的回复',
      now: new Date(t0.getTime() + 5000),
    })
    expect(reply.status).toBe('created')
    if (reply.status !== 'created') throw new Error('Expected reply created')

    const guestView = await store.listVisibleForPost(postId)
    expect(guestView[0].replies).toHaveLength(0)
    const bobView = await store.listVisibleForPost(postId, { userId: bobId })
    expect(bobView[0].replies).toHaveLength(1)
    expect(bobView[0].replies[0].status).toBe('pending')

    // Bob 的二级回复尚未精选时，Alice 看不到也无权回复它
    const blockedReplyToPending = await store.createComment({
      postId,
      userId: aliceId,
      parentId: reply.comment.id,
      body: '回复未公开的子评论',
      now: new Date(t0.getTime() + 60_000),
    })
    expect(blockedReplyToPending.status).toBe('invalid')

    // 管理员发布 Bob 回复后，Alice 点 Bob 回复“再回复” -> 自动扁平归并至主评论并附带 replyToAuthor，且父隐藏仍会整组屏蔽
    await store.moderateComment({ id: reply.comment.id, status: 'published' })
    expect((await store.listVisibleForPost(postId))[0].replies).toHaveLength(1)

    const nested = await store.createComment({
      postId,
      userId: aliceId,
      parentId: reply.comment.id,
      body: '回复 Bob 的讨论',
      now: new Date(t0.getTime() + 65_000),
    })
    expect(nested.status).toBe('created')
    if (nested.status !== 'created') throw new Error('Expected flattened reply')
    expect(nested.comment.parentId).toBe(created.comment.id)
    expect(nested.comment.replyToAuthor).toEqual({ id: bobId, name: 'User bob' })

    await store.moderateComment({ id: created.comment.id, status: 'hidden' })
    expect(await store.listVisibleForPost(postId)).toHaveLength(0)
    expect(await store.listVisibleForPost(postId, { userId: bobId })).toHaveLength(0)
    expect(await store.listVisibleForPost(postId, { userId: adminId, isAdmin: true })).toHaveLength(1)
  })

  it('强制 30 秒防刷冷却、封禁用户拦截、禁止评论未发布草稿，以及已公开评论编辑后回退 pending', async () => {
    const store = createCommentStore(db)
    const adminId = await seedUser('admin-2', 'admin-gh-1')
    const aliceId = await seedUser('alice-2', 'gh-alice-2')
    const bobId = await seedUser('bob-2', 'gh-bob-2')
    const postId = await seedPublishedPost()
    const draftId = randomUUID()
    await createWritingStore(db).write({
      postId: draftId,
      operationId: randomUUID(),
      expectedRevisionId: null,
      intent: 'save',
      content: { title: 'Draft Only', description: '', body: 'secret' },
    })

    // 未发布草稿不可评论
    expect(
      await store.createComment({ postId: draftId, userId: aliceId, body: 'hi' }),
    ).toMatchObject({ status: 'not_found' })

    const t0 = new Date('2026-11-29T11:00:00.000Z')
    const first = await store.createComment({ postId, userId: aliceId, body: 'First comment', now: t0 })
    expect(first.status).toBe('created')
    if (first.status !== 'created') throw new Error('Expected first comment')

    // 10 秒后连发触发 30 秒防刷限流
    const rapid = await store.createComment({
      postId,
      userId: aliceId,
      body: 'Spam burst',
      now: new Date(t0.getTime() + 10_000),
    })
    expect(rapid).toMatchObject({ status: 'rate_limited' })

    // 管理员不受限流且直接 published
    const adminComment = await store.createComment({
      postId,
      userId: adminId,
      body: 'Author welcome note',
      isAdmin: true,
      now: t0,
    })
    expect(adminComment).toMatchObject({
      status: 'created',
      comment: { status: 'published', author: { isAdmin: true } },
    })

    // 管理员精选 Alice 评论后，Alice 编辑它会回退为 pending，且 Bob 无权编辑/删除
    await store.moderateComment({ id: first.comment.id, status: 'published' })
    expect(
      await store.updateOwnComment({ id: first.comment.id, userId: bobId, body: 'hack' }),
    ).toMatchObject({ status: 'forbidden' })

    const edited = await store.updateOwnComment({
      id: first.comment.id,
      userId: aliceId,
      body: 'Edited content',
    })
    expect(edited).toMatchObject({
      status: 'updated',
      comment: { body: 'Edited content', status: 'pending' },
    })

    // 拉黑 Alice 后无法再发或改评论
    await createUserControlStore(db).setUserStatus(aliceId, { status: 'blocked' })
    expect(
      await store.createComment({
        postId,
        userId: aliceId,
        body: 'After block',
        now: new Date(t0.getTime() + 60_000),
      }),
    ).toMatchObject({ status: 'blocked' })

    // 管理员列表包含 postTitle 与 authorStatus
    const adminQueue = await store.listForAdmin({ status: 'all' })
    expect(adminQueue.find(c => c.id === first.comment.id)).toMatchObject({
      postTitle: 'Commentable Post',
      authorStatus: 'blocked',
    })
  })

  it('新评论可选 Webhook 通知支持加密落库、脱敏展示、探活并拒绝空 URL 启用', async () => {
    const initial = await getCommentWebhookSettingsView(db)
    expect(initial.enabled).toBe(false)
    expect(initial.hasWebhookUrl).toBe(false)

    await expect(
      saveCommentWebhookSettings(db, { enabled: true }, TEST_WEBHOOK_SECRET),
    ).rejects.toThrow()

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
      { fetchImpl: fetchMock as unknown as typeof fetch, masterSecret: TEST_WEBHOOK_SECRET },
    )
    expect(skipped).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()

    const saved = await saveCommentWebhookSettings(
      db,
      { enabled: true, webhookUrl: 'https://hooks.example.com/secret-token-9876' },
      TEST_WEBHOOK_SECRET,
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
      { fetchImpl: fetchMock as unknown as typeof fetch, masterSecret: TEST_WEBHOOK_SECRET },
    )
    expect(sent).toBe(true)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('https://hooks.example.com/secret-token-9876')

    const ping = await testCommentWebhook(
      db,
      {},
      { fetchImpl: fetchMock as unknown as typeof fetch, masterSecret: TEST_WEBHOOK_SECRET },
    )
    expect(ping.ok).toBe(true)
  })
})
