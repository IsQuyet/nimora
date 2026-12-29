// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { openDatabase, type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createTestPost } from '@/test/post-commands'
import { createPostStore } from './store'
import { createWritingStore } from './writing-store'

let shared: SharedTestDatabase
let database: ManagedDatabase

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  database = await openDatabase(shared.url)
})

afterEach(async () => {
  await database?.close()
})

afterAll(async () => {
  await shared?.close()
})

describe('公开文章互链与上下篇隔离', () => {
  it('双向与单向链接严格过滤私有文章，转私有后自动从阅读页脚消失', async () => {
    const writer = createWritingStore(database)
    const store = createPostStore(database)

    const a = await createTestPost(writer, { title: 'Post A', date: '2026-01-01', body: 'Start.' })
    const b = await createTestPost(writer, {
      title: 'Post B',
      date: '2026-01-02',
      body: `See [A](/blog/${a.id})`,
    })
    const priv = await createTestPost(
      writer,
      { title: 'Secret', date: '2026-01-03', body: `Ref [A](/blog/${a.id})` },
      { visibility: 'private' },
    )

    const footerA = await store.getPublishedPostReadingFooter(a.id)
    expect(footerA.connections.map(c => ({ id: c.id, relation: c.relation }))).toEqual([
      { id: b.id, relation: 'incoming' },
    ])
    expect(footerA.newer?.id).toBe(b.id)
    expect(footerA.connections.some(c => c.id === priv.id)).toBe(false)

    await store.setVisibility(b.id, 'private')
    const afterPrivate = await store.getPublishedPostReadingFooter(a.id)
    expect(afterPrivate.connections).toEqual([])
    expect(afterPrivate.newer).toBeNull()
  })
})
