// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createGalleryStore } from '@/modules/gallery/server/store'
import { createFileMediaStorage } from '@/modules/media/server/storage'
import { posts } from '@/modules/posts/server/schema'
import { createPostStore } from '@/modules/posts/server/store'
import { createSiteStore } from '@/modules/site/server/site-store'
import { bootstrapDatabaseSeed } from './bootstrap-seed'

let shared: SharedTestDatabase
let directory: string
let database: ManagedDatabase

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-bootstrap-seed-'))
  await shared.reset()
  database = await shared.open()
})

afterEach(async () => {
  await database?.close()
  if (directory) rmSync(directory, { recursive: true, force: true })
})

afterAll(async () => {
  await shared?.close()
})

describe('空库一次性示例数据引导 (Bootstrap Seed)', () => {
  it('首次无画廊存储时只导入站点资料与示例文章，补齐存储能力后补种画廊且删除后不复活', async () => {
    const first = await bootstrapDatabaseSeed(database, {
      canSeedGallery: false,
    })
    expect(first.coreSeeded).toBe(true)
    expect(first.gallerySeeded).toBe(false)
    expect(first.importedPosts).toBeGreaterThanOrEqual(2)

    const postsBeforeDelete = await createPostStore(database).listPublishedPosts()
    expect(postsBeforeDelete.length).toBeGreaterThanOrEqual(2)
    const siteConfig = await createSiteStore(database).getConfig()
    expect(siteConfig.projects.length).toBeGreaterThan(0)

    // 管理员删掉其中一篇文章后，再次执行引导也不会复活。
    await database.delete(posts).where(eq(posts.id, postsBeforeDelete[0].id))
    const storage = createFileMediaStorage(join(directory, 'media'))
    const second = await bootstrapDatabaseSeed(database, {
      canSeedGallery: true,
      storage,
    })
    expect(second.coreSeeded).toBe(false)
    expect(second.gallerySeeded).toBe(true)
    expect(second.importedGallery).toBeGreaterThanOrEqual(3)

    const postsAfterSecond = await createPostStore(database).listPublishedPosts()
    expect(postsAfterSecond).toHaveLength(postsBeforeDelete.length - 1)

    // 管理员删除画廊条目后，再次执行也不会重新写入示例画廊。
    const gallery = createGalleryStore(database)
    const initialPhotos = await gallery.listPublished()
    expect(initialPhotos.length).toBeGreaterThanOrEqual(3)
    await gallery.remove(initialPhotos[0].id)

    const third = await bootstrapDatabaseSeed(database, {
      canSeedGallery: true,
      storage,
    })
    expect(third.coreSeeded).toBe(false)
    expect(third.gallerySeeded).toBe(false)
    expect(await gallery.listPublished()).toHaveLength(initialPhotos.length - 1)
  })
})
