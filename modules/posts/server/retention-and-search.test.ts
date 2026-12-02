// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabaseConnections, type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import {
  createPostStore,
  DEFAULT_MAX_NON_ANCHOR_REVISIONS,
  listPublishedPostDocuments,
  prunePostRevisions,
} from './store'
import { createWritingStore } from './writing-store'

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
  await db?.close()
  await closeDatabaseConnections()
})

afterAll(async () => {
  await shared?.close()
})

describe('搜索 SQL 相关性召回与 post_revisions 锚点保留裁剪', () => {
  it('listPublishedPostDocuments 按 SQL 相关性加权排序，较早期的标题精确匹配不会被更新的正文弱匹配在 LIMIT 中挤掉', async () => {
    const writer = createWritingStore(db)

    // 1. 先发布一篇很早的“标题精确命中”文章
    const oldExactId = randomUUID()
    const oldWrite = await writer.write({
      postId: oldExactId,
      operationId: randomUUID(),
      expectedRevisionId: null,
      intent: 'publish',
      content: {
        title: 'PostgreSQL Circuit Breaker Guide',
        description: 'Deep dive',
        body: 'Architectural reference.',
        category: 'Engineering',
        tags: ['postgres'],
        coverImage: '',
        customPublishedAt: '2024-01-01T00:00:00.000Z',
      },
    })
    expect(oldWrite.status).toBe('success')

    // 2. 再发布 6 篇更新但仅正文弱提及 "postgres" 的文章
    for (let i = 0; i < 6; i += 1) {
      const res = await writer.write({
        postId: randomUUID(),
        operationId: randomUUID(),
        expectedRevisionId: null,
        intent: 'publish',
        content: {
          title: `Daily Note #${i}`,
          description: 'Short note',
          body: `Mentioned postgres briefly in paragraph ${i}.`,
          category: 'Notes',
          tags: [],
          coverImage: '',
          customPublishedAt: `2026-12-0${i + 1}T00:00:00.000Z`,
        },
      })
      expect(res.status).toBe('success')
    }

    // 即使 SQL LIMIT 设为 3（小于匹配总数 7），较老的标题匹配文章也排在首位、绝不被截断丢弃
    const docs = await listPublishedPostDocuments(db, { terms: ['postgres'], limit: 3 })
    expect(docs).toHaveLength(3)
    expect(docs[0]?.id).toBe(oldExactId)
  })

  it('高频保存自动裁剪超额非锚点修订，同时严格保留当前草稿、全部历史发布版本及 restore 溯源锚点', async () => {
    const writer = createWritingStore(db)
    const store = createPostStore(db)
    const postId = randomUUID()

    // 初始创建并立即发布一次（锚点 #1：早期发布版本）
    const created = await writer.write({
      postId,
      operationId: randomUUID(),
      expectedRevisionId: null,
      intent: 'publish',
      content: { title: 'Retention Post', description: '', body: 'Published v1' },
    })
    if (created.status !== 'success') throw new Error('Expected initial publish')
    const firstPublishedRevId = created.value.draft.revisionId
    let expectedRev = firstPublishedRevId

    // 写一个早期草稿快照，并随后通过 restore 引用它（锚点 #2：被 restore 引用的溯源修订）
    const restoreSourceWrite = await writer.write({
      postId,
      operationId: randomUUID(),
      expectedRevisionId: expectedRev,
      intent: 'save',
      content: { title: 'Retention Post', description: '', body: 'Restore target snapshot' },
    })
    if (restoreSourceWrite.status !== 'success') throw new Error('Expected restore source save')
    const restoreSourceRevId = restoreSourceWrite.value.draft.revisionId
    expectedRev = restoreSourceRevId

    // 连续保存 38 次普通草稿（超过默认上限 30）
    for (let i = 1; i <= 38; i += 1) {
      const saved = await writer.write({
        postId,
        operationId: randomUUID(),
        expectedRevisionId: expectedRev,
        intent: 'save',
        content: { title: 'Retention Post', description: '', body: `Draft iteration ${i}` },
      })
      if (saved.status !== 'success') throw new Error(`Expected save #${i}`)
      expectedRev = saved.value.draft.revisionId
    }

    // 验证自动裁剪已生效：总修订数 = 1（首次发布锚点）+ 1（当前草稿锚点）+ 30（最新非锚点）= 32
    const afterAutoPrune = await store.listRevisions(postId)
    expect(afterAutoPrune.length).toBe(DEFAULT_MAX_NON_ANCHOR_REVISIONS + 2)
    const remainingIds = new Set(afterAutoPrune.map(r => r.id))
    expect(remainingIds.has(firstPublishedRevId)).toBe(true)
    expect(remainingIds.has(expectedRev)).toBe(true)

    // 再从早期发布锚点恢复一次，生成 restore 修订并手动按更严格上限（maxNonAnchorRevisions: 3）裁剪
    const restored = await store.restoreRevision(postId, firstPublishedRevId, expectedRev)
    if (restored.status !== 'success') throw new Error('Expected restore success')
    const restoreRevId = restored.value.revisionId

    // 再保存一次草稿，使 restoreRevId 变成非锚点但仍在保留集内，确保 restore 链与外键完好
    const finalSave = await writer.write({
      postId,
      operationId: randomUUID(),
      expectedRevisionId: restoreRevId,
      intent: 'save',
      content: { title: 'Retention Post', description: '', body: 'Final draft' },
    })
    if (finalSave.status !== 'success') throw new Error('Expected final save')
    const currentDraftRevId = finalSave.value.draft.revisionId

    const prunedCount = await prunePostRevisions(db, postId, { maxNonAnchorRevisions: 3 })
    expect(prunedCount).toBeGreaterThan(20)

    const finalRevisions = await store.listRevisions(postId)
    const finalIds = new Set(finalRevisions.map(r => r.id))
    // 1 个发布锚点 + 1 个当前草稿锚点 + 3 个最新非锚点 = 5
    expect(finalRevisions).toHaveLength(5)
    expect(finalIds.has(firstPublishedRevId)).toBe(true)
    expect(finalIds.has(currentDraftRevId)).toBe(true)
    expect(finalIds.has(restoreRevId)).toBe(true)
  })
})
