// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createTestPost, pushTestUpdate } from '@/test/post-commands'
import { postVersions } from './schema'
import { createPostStore, importPublishedPosts, listPublishedPostDocuments, type PostStore } from './store'
import { createWritingStore } from './writing-store'
import type { WritingStore } from '../writing'

let shared: SharedTestDatabase
let database: ManagedDatabase
let store: PostStore
let writer: WritingStore

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  database = await openDatabase(shared.url)
  store = createPostStore(database)
  writer = createWritingStore(database)
})

afterEach(async () => {
  await database?.close()
})

afterAll(async () => {
  await shared?.close()
})

describe('统一服务器文章、有限历史与截断回退', () => {
  it('新建默认公开并自动补全当天日期，新建私有允许无日期且首次转公开补全日期不增版本', async () => {
    const pub = await createTestPost(writer, { title: 'Public Post', body: 'Hello world.' })
    expect(pub.visibility).toBe('public')
    expect(pub.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)

    const priv = await createTestPost(writer, { title: 'Private Note', body: 'Secret.' }, { visibility: 'private' })
    expect(priv.visibility).toBe('private')
    expect(priv.date).toBeNull()
    expect(await store.getPublicPost(priv.id)).toBeNull()

    const toggled = await store.setVisibility(priv.id, 'public')
    expect(toggled.status).toBe('success')
    if (toggled.status !== 'success') return
    expect(toggled.value.visibility).toBe('public')
    expect(toggled.value.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(toggled.value.currentVersionId).toBe(priv.currentVersionId)
    expect(await store.listVersions(priv.id)).toHaveLength(1)
    expect((await store.getPublicPost(priv.id))?.title).toBe('Private Note')
  })

  it('更新保留目标可见性与原有日期，内容无变化不生成新版本，历史最多保留 3 份', async () => {
    const v1 = await createTestPost(writer, { title: 'V1', date: '2025-05-01', body: 'One' }, { visibility: 'private' })

    // 相同内容不新增版本
    const noop = await writer.push({
      postId: v1.id,
      operationId: randomUUID(),
      expectedVersionId: v1.currentVersionId,
      expectedWriteGeneration: v1.writeGeneration,
      content: { title: 'V1', date: null, category: '', tags: [], coverImage: '', body: 'One' },
    })
    expect(noop.status).toBe('success')
    if (noop.status === 'success') {
      expect(noop.value.versionCreated).toBe(false)
      expect(noop.value.post.currentVersionId).toBe(v1.currentVersionId)
      expect(noop.value.post.date).toBe('2025-05-01')
    }

    const v2 = await pushTestUpdate(writer, v1, { title: 'V2', body: 'Two' })
    expect(v2.visibility).toBe('private')
    expect(v2.date).toBe('2025-05-01')

    const v3 = await pushTestUpdate(writer, v2, { title: 'V3', date: '2026-01-10', body: 'Three' })
    expect(v3.date).toBe('2026-01-10')

    const v4 = await pushTestUpdate(writer, v3, { title: 'V4', body: 'Four' })
    const versions = await store.listVersions(v1.id)
    expect(versions.map(v => v.title)).toEqual(['V4', 'V3', 'V2'])
    expect(versions).toHaveLength(3)
    expect(v4.currentVersionId).toBe(versions[0].id)
  })

  it('截断式回退：从 3 份回到第 2 份后只剩 2 份并保留原版本 ID，旧并发请求被代次拦截', async () => {
    const v1 = await createTestPost(writer, { title: 'V1', body: 'Body 1' })
    const v2 = await pushTestUpdate(writer, v1, { title: 'V2', body: 'Body 2' })
    const v3 = await pushTestUpdate(writer, v2, { title: 'V3', body: 'Body 3' })

    const rolled = await store.rollbackVersion(v1.id, v2.currentVersionId, v3.currentVersionId, v3.writeGeneration)
    expect(rolled.status).toBe('success')
    if (rolled.status !== 'success') return

    expect(rolled.value.currentVersionId).toBe(v2.currentVersionId)
    expect(rolled.value.title).toBe('V2')
    expect(rolled.value.writeGeneration).toBe(v3.writeGeneration + 1)

    const remaining = await store.listVersions(v1.id)
    expect(remaining.map(v => v.id)).toEqual([v2.currentVersionId, v1.currentVersionId])

    // 模拟持有旧 v2 快照的陈旧客户端尝试覆盖（ABA 防护）
    const stalePush = await writer.push({
      postId: v1.id,
      operationId: randomUUID(),
      expectedVersionId: v2.currentVersionId,
      expectedWriteGeneration: v2.writeGeneration,
      content: { title: 'Stale', date: null, category: '', tags: [], coverImage: '', body: 'Old client' },
    })
    expect(stalePush.status).toBe('conflict')

    // 使用最新代次重新 Push
    const v4 = await pushTestUpdate(writer, rolled.value, { title: 'V4', body: 'Body 4' })
    expect((await store.listVersions(v1.id)).map(v => v.title)).toEqual(['V4', 'V2', 'V1'])
    expect(v4.currentVersionId).not.toBe(v3.currentVersionId)
  })

  it('版本内容受不可变触发器保护，禁止原地篡改正文', async () => {
    const post = await createTestPost(writer, { title: 'Immutable', body: 'Original' })
    await expect(
      database.update(postVersions).set({ body: 'Tampered' }).where(eq(postVersions.id, post.currentVersionId)),
    ).rejects.toThrow()
    expect((await store.getPost(post.id))?.body).toBe('Original')
  })

  it('批量导入公开文章跳过已存在 ID，搜索查询只召回公开文章且按相关性排序', async () => {
    const id1 = randomUUID()
    const id2 = randomUUID()
    const first = await importPublishedPosts(database, [
      { id: id1, title: 'Rust Ownership Guide', body: 'Memory safety without GC.' },
      { id: id2, title: 'Notes', body: 'Mentions Rust once.' },
    ])
    expect(first).toEqual({ imported: 2, skipped: 0 })
    expect(await importPublishedPosts(database, [{ id: id1, title: 'Ignored', body: 'X' }])).toEqual({
      imported: 0,
      skipped: 1,
    })

    await createTestPost(writer, { title: 'Private Rust Secret', body: 'Hidden.' }, { visibility: 'private' })
    const docs = await listPublishedPostDocuments(database, { terms: ['Rust'] })
    expect(docs.map(doc => doc.id)).toEqual([id1, id2])
  })
})
