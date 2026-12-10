// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createTestDraft, publishTestDraft, saveTestDraft } from '@/test/post-commands'
import { createPostStore, importPublishedPosts } from './store'
import { createWritingStore } from './writing-store'

let shared: SharedTestDatabase
let database: ManagedDatabase

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  database = await shared.open()
})

afterEach(async () => {
  await database?.close()
})

afterAll(async () => {
  await shared?.close()
})

describe('文章双向站内关联与相邻翻页导航', () => {
  it('按相互提及、文中提及、提及本文三态合并去重，且批量互链导入不触发外键冲突', async () => {
    const idA = '11111111-1111-4111-8111-111111111111'
    const idB = '22222222-2222-4222-8222-222222222222'
    const idC = '33333333-3333-4333-8333-333333333333'
    const idD = '44444444-4444-4444-8444-444444444444'
    const idE = '55555555-5555-4555-8555-555555555555'

    await importPublishedPosts(database, [
      {
        id: idA,
        title: '文章 A',
        description: '',
        body: `先提到 [C](/blog/${idC})，再提到 [B](/blog/${idB})，最后再次提到 [C 锚点](/blog/${idC}#sec)。`,
        customPublishedAt: '2026-01-03T00:00:00.000Z',
      },
      {
        id: idB,
        title: '文章 B',
        description: '',
        body: `互相引用 [A](/blog/${idA})。`,
        customPublishedAt: '2026-01-02T00:00:00.000Z',
      },
      {
        id: idC,
        title: '文章 C',
        description: '',
        body: '独立文章，不链接回 A。',
        customPublishedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: idD,
        title: '文章 D（较早反链）',
        description: '',
        body: `引用了 [A](/blog/${idA})。`,
        customPublishedAt: '2026-01-04T00:00:00.000Z',
      },
      {
        id: idE,
        title: '文章 E（较新反链）',
        description: '',
        body: `较新引用了 [A](/blog/${idA})。`,
        customPublishedAt: '2026-01-05T00:00:00.000Z',
      },
    ])

    const store = createPostStore(database)
    const footerA = await store.getPublishedPostReadingFooter(idA)
    expect(footerA.connections).toEqual([
      { id: idB, title: '文章 B', publishedAt: '2026-01-02T00:00:00.000Z', relation: 'mutual' },
      { id: idC, title: '文章 C', publishedAt: '2026-01-01T00:00:00.000Z', relation: 'outgoing' },
      { id: idE, title: '文章 E（较新反链）', publishedAt: '2026-01-05T00:00:00.000Z', relation: 'incoming' },
      { id: idD, title: '文章 D（较早反链）', publishedAt: '2026-01-04T00:00:00.000Z', relation: 'incoming' },
    ])

    const footerC = await store.getPublishedPostReadingFooter(idC)
    expect(footerC.connections).toEqual([
      { id: idA, title: '文章 A', publishedAt: '2026-01-03T00:00:00.000Z', relation: 'incoming' },
    ])
  })

  it('严格隔离草稿、历史修订残留、撤稿与删文，不泄露未发布内容', async () => {
    const writer = createWritingStore(database)
    const store = createPostStore(database)

    const targetDraft = await createTestDraft(writer, {
      title: '尚未发布的草稿 B',
      description: '',
      body: '草稿正文',
    })

    const postADraft = await createTestDraft(writer, {
      title: '已发布文章 A',
      description: '',
      body: `提前链接了 [草稿 B](/blog/${targetDraft.id})。`,
    })
    await publishTestDraft(writer, postADraft)

    // 1. 目标文章 B 尚未发布，A 的关联列表不得泄露 B
    expect((await store.getPublishedPostReadingFooter(postADraft.id)).connections).toEqual([])

    // 2. 草稿 C 引用了 A，但未发布，A 的反向链接不得泄露 C
    const draftC = await createTestDraft(writer, {
      title: '未发布草稿 C',
      description: '',
      body: `引用 [A](/blog/${postADraft.id})`,
    })
    expect((await store.getPublishedPostReadingFooter(postADraft.id)).connections).toEqual([])

    // 3. 当 B 正式发布后，A → B 的关联自动生效；随后 B 在草稿态新增对 A 的引用，未发布前仍应为单向
    await publishTestDraft(writer, targetDraft)
    expect((await store.getPublishedPostReadingFooter(postADraft.id)).connections.map(c => [c.id, c.relation])).toEqual([
      [targetDraft.id, 'outgoing'],
    ])
    expect((await store.getPublishedPostReadingFooter(targetDraft.id)).connections.map(c => [c.id, c.relation])).toEqual([
      [postADraft.id, 'incoming'],
    ])

    const bEdited = await saveTestDraft(writer, targetDraft, {
      title: targetDraft.title,
      description: '',
      body: `回链 [A](/blog/${postADraft.id})`,
    })
    expect((await store.getPublishedPostReadingFooter(postADraft.id)).connections.map(c => [c.id, c.relation])).toEqual([
      [targetDraft.id, 'outgoing'],
    ])

    // 4. B 正式发布回链后升级为相互提及
    await publishTestDraft(writer, bEdited)
    expect((await store.getPublishedPostReadingFooter(postADraft.id)).connections.map(c => [c.id, c.relation])).toEqual([
      [targetDraft.id, 'mutual'],
    ])

    // 5. B 再次编辑并删掉对 A 的链接后发布，不能残留旧 publication 的幽灵反向链接
    const bRemovedLink = await saveTestDraft(writer, bEdited, {
      title: bEdited.title,
      description: '',
      body: '不再引用 A。',
    })
    await publishTestDraft(writer, bRemovedLink)
    expect((await store.getPublishedPostReadingFooter(postADraft.id)).connections.map(c => [c.id, c.relation])).toEqual([
      [targetDraft.id, 'outgoing'],
    ])

    // 6. 撤稿 B 后关联立即消失；删除 B 不被引用阻塞
    expect(await store.unpublishPost(targetDraft.id)).toBe('unpublished')
    expect((await store.getPublishedPostReadingFooter(postADraft.id)).connections).toEqual([])
    expect(await store.deletePost(targetDraft.id)).toBe(true)
    expect(draftC.id).toBeTruthy()
  })

  it('较新一篇 / 较早一篇与 listPublishedPosts 排序完全一致（含同时间戳 tie-breaker）', async () => {
    const id1 = '00000000-0000-4000-8000-000000000001'
    const id2 = '00000000-0000-4000-8000-000000000002'
    const id3 = '00000000-0000-4000-8000-000000000003'
    const id4 = '00000000-0000-4000-8000-000000000004'

    await importPublishedPosts(database, [
      { id: id1, title: '同时间 A', description: '', body: '1', customPublishedAt: '2026-02-02T00:00:00.000Z' },
      { id: id2, title: '同时间 B', description: '', body: '2', customPublishedAt: '2026-02-02T00:00:00.000Z' },
      { id: id3, title: '最新一篇', description: '', body: '3', customPublishedAt: '2026-02-03T00:00:00.000Z' },
      { id: id4, title: '最早一篇', description: '', body: '4', customPublishedAt: '2026-02-01T00:00:00.000Z' },
    ])

    // 再额外建一篇未发布草稿，确认不会出现在相邻翻页里
    const writer = createWritingStore(database)
    await createTestDraft(writer, {
      title: '未发布草稿',
      description: '',
      body: 'draft',
      customPublishedAt: '2026-02-04T00:00:00.000Z',
    })

    const store = createPostStore(database)
    const ordered = await store.listPublishedPosts()
    expect(ordered.map(p => p.id)).toEqual([id3, id1, id2, id4])

    for (let index = 0; index < ordered.length; index += 1) {
      const current = ordered[index]
      const expectedNewer = ordered[index - 1]?.id ?? null
      const expectedOlder = ordered[index + 1]?.id ?? null
      const footer = await store.getPublishedPostReadingFooter(current.id)
      expect(footer.newer?.id ?? null).toBe(expectedNewer)
      expect(footer.older?.id ?? null).toBe(expectedOlder)
    }
  })
})
