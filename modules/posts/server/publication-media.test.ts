// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { type ManagedDatabase } from '@/lib/server/database'
import { createFileMediaStorage } from '@/modules/media/server/storage'
import { createMediaStore } from '@/modules/media/server/store'
import { prepareMediaUpload } from '@/modules/media/server/upload'
import { createTestImage } from '@/test/media-fixtures'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createTestPost, pushTestUpdate } from '@/test/post-commands'
import { findPostMediaBlocker } from './media-admin'
import { isMediaPublished } from './storage'
import { createPostStore } from './store'
import { createWritingStore } from './writing-store'

let shared: SharedTestDatabase
let directory: string
let database: ManagedDatabase
let png: Buffer

beforeAll(async () => {
  shared = await startSharedTestDatabase()
  png = await createTestImage()
})

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-post-media-'))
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

async function uploadPhoto() {
  const prep = await prepareMediaUpload({
    id: randomUUID(),
    originalName: 'photo.png',
    declaredType: 'image/png',
    bytes: png,
  })
  if (prep.status !== 'success') throw new Error(prep.message)
  const media = createMediaStore(database, createFileMediaStorage(join(directory, 'media')))
  await media.upload(prep.value)
  return prep.value.id
}

describe('文章版本与媒体访问/防删分离', () => {
  it('私有文章引用的媒体防删但不允许匿名公开访问，转公开后允许匿名访问', async () => {
    const mediaId = await uploadPhoto()
    const writer = createWritingStore(database)
    const store = createPostStore(database)

    const priv = await createTestPost(
      writer,
      { title: 'Private', body: `![pic](/media/${mediaId})` },
      { visibility: 'private' },
    )
    expect(await isMediaPublished(database, mediaId)).toBe(false)
    expect(await findPostMediaBlocker(database, mediaId)).not.toBeNull()

    await store.setVisibility(priv.id, 'public')
    expect(await isMediaPublished(database, mediaId)).toBe(true)
  })

  it('公开文章新版移除图片后立刻停止匿名访问，但历史版本仍在时继续防删；裁剪或回退移除后释放', async () => {
    const mediaId = await uploadPhoto()
    const writer = createWritingStore(database)
    const store = createPostStore(database)

    const v1 = await createTestPost(writer, { title: 'V1', body: `![pic](/media/${mediaId})` })
    expect(await isMediaPublished(database, mediaId)).toBe(true)

    const v2 = await pushTestUpdate(writer, v1, { title: 'V2', body: 'No image now.' })
    expect(await isMediaPublished(database, mediaId)).toBe(false)
    expect(await findPostMediaBlocker(database, mediaId)).not.toBeNull()

    // 再推两版（共 4 版），v1 被裁剪出 3 份上限，媒体级联解绑可删
    const v3 = await pushTestUpdate(writer, v2, { title: 'V3', body: 'Still no image.' })
    await pushTestUpdate(writer, v3, { title: 'V4', body: 'Fourth version.' })
    expect(await findPostMediaBlocker(database, mediaId)).toBeNull()

    // 截断回退释放较新版本引用的媒体
    const mediaId2 = await uploadPhoto()
    const current = (await store.getPost(v1.id))!
    const withNewImg = await pushTestUpdate(writer, current, { title: 'V5', body: `![new](/media/${mediaId2})` })
    expect(await isMediaPublished(database, mediaId2)).toBe(true)

    await store.rollbackVersion(v1.id, current.currentVersionId, withNewImg.currentVersionId, withNewImg.writeGeneration)
    expect(await isMediaPublished(database, mediaId2)).toBe(false)
    expect(await findPostMediaBlocker(database, mediaId2)).toBeNull()
  })

  it('悬空图片引用导致 Push 事务回滚，不写入版本', async () => {
    const writer = createWritingStore(database)
    const store = createPostStore(database)
    const postId = randomUUID()
    const res = await writer.push({
      postId,
      operationId: randomUUID(),
      expectedVersionId: null,
      content: { title: 'Broken', date: null, category: '', tags: [], coverImage: '', body: `![x](/media/${randomUUID()})` },
    })
    expect(res.status).toBe('invalid')
    expect(await store.getPost(postId)).toBeNull()
  })
})
