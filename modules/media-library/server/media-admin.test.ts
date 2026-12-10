// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createGalleryStore } from '@/modules/gallery/server/store'
import { createFileMediaStorage, type MediaStorage } from '@/modules/media/server/storage'
import { createMediaStore } from '@/modules/media/server/store'
import { prepareMediaUpload } from '@/modules/media/server/upload'
import { createWritingStore } from '@/modules/posts/server/writing-store'
import { createTestImage } from '@/test/media-fixtures'
import { createTestDraft, publishTestDraft, saveTestDraft } from '@/test/post-commands'
import { deleteSiteAdminMedia, isSiteMediaPublished, listSiteAdminMedia } from './media-admin'

let shared: SharedTestDatabase
let directory: string
let database: ManagedDatabase
let storage: MediaStorage

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-site-media-admin-'))
  await shared.reset()
  database = await shared.open()
  storage = createFileMediaStorage(join(directory, 'media'))
})

afterEach(async () => {
  await database?.close()
  if (directory) rmSync(directory, { recursive: true, force: true })
})

afterAll(async () => {
  await shared?.close()
})

async function uploadAsset(name: string) {
  const bytes = await createTestImage()
  const prepared = await prepareMediaUpload({
    id: randomUUID(),
    originalName: name,
    declaredType: 'image/png',
    bytes,
  })
  if (prepared.status !== 'success') throw new Error(prepared.message)
  const result = await createMediaStore(database, storage).upload(prepared.value)
  if (result.status !== 'success') throw new Error('Expected media upload to succeed.')
  return result.value
}

describe('跨模块媒体引用、公开判断与删除守卫', () => {
  it('合并文章与画廊引用，并保护仍被引用的图片不被删除', async () => {
    const unused = await uploadAsset('unused.png')
    const galleryDraftImg = await uploadAsset('gallery-draft.png')
    const galleryPubImg = await uploadAsset('gallery-pub.png')
    const postDraftOnlyImg = await uploadAsset('post-draft-only.png')
    const postPubImg = await uploadAsset('post-pub.png')
    const historicalPostImg = await uploadAsset('post-historical.png')

    const gallery = createGalleryStore(database)
    const draftItem = await gallery.save({
      mediaId: galleryDraftImg.id,
      title: 'Draft shot',
      caption: '',
      location: '',
      takenAt: null,
      status: 'draft',
    })
    const pubItem = await gallery.save({
      mediaId: galleryPubImg.id,
      title: 'Published shot',
      caption: '',
      location: '',
      takenAt: null,
      status: 'published',
    })
    expect(draftItem.status).toBe('success')
    expect(pubItem.status).toBe('success')

    const writer = createWritingStore(database)
    const draftOnlyPost = await createTestDraft(writer, {
      title: 'Draft only post',
      description: '',
      body: `![draft-only](/media/${postDraftOnlyImg.id})`,
    })
    const post = await createTestDraft(writer, {
      title: 'Post with image',
      description: '',
      body: `![post](/media/${postPubImg.id})\n\n![old](/media/${historicalPostImg.id})`,
    })
    const published = await publishTestDraft(writer, post)
    const edited = await saveTestDraft(writer, { ...post, revisionId: published.revisionId }, {
      title: 'Post with image',
      description: '',
      body: `![post](/media/${postPubImg.id})`,
    })
    await publishTestDraft(writer, edited)

    expect(await isSiteMediaPublished(database, unused.id)).toBe(false)
    expect(await isSiteMediaPublished(database, galleryDraftImg.id)).toBe(false)
    expect(await isSiteMediaPublished(database, galleryPubImg.id)).toBe(true)
    expect(await isSiteMediaPublished(database, postDraftOnlyImg.id)).toBe(false)
    expect(await isSiteMediaPublished(database, postPubImg.id)).toBe(true)

    const items = await listSiteAdminMedia(database, storage)
    const byId = new Map(items.map(item => [item.asset.id, item]))
    expect(byId.get(galleryDraftImg.id)?.galleryReferences).toHaveLength(1)
    expect(byId.get(galleryPubImg.id)?.galleryReferences).toHaveLength(1)
    expect(byId.get(postDraftOnlyImg.id)?.postReferences).toEqual([{
      postId: draftOnlyPost.id,
      title: 'Draft only post',
      inDraft: true,
      inPublished: false,
      publicationCount: 0,
    }])
    expect(byId.get(postPubImg.id)?.postReferences).toEqual([{
      postId: post.id,
      title: 'Post with image',
      inDraft: true,
      inPublished: true,
      publicationCount: 2,
    }])
    expect(byId.get(historicalPostImg.id)?.postReferences).toEqual([{
      postId: post.id,
      title: 'Post with image',
      inDraft: false,
      inPublished: false,
      publicationCount: 1,
    }])

    expect(await deleteSiteAdminMedia(database, storage, 'not-a-uuid')).toMatchObject({ status: 'invalid' })
    expect(await deleteSiteAdminMedia(database, storage, randomUUID())).toEqual({ status: 'missing' })
    expect(await deleteSiteAdminMedia(database, storage, galleryDraftImg.id)).toMatchObject({ status: 'referenced' })
    expect(await deleteSiteAdminMedia(database, storage, galleryPubImg.id)).toMatchObject({ status: 'referenced' })
    expect(await deleteSiteAdminMedia(database, storage, postDraftOnlyImg.id)).toEqual({
      status: 'referenced',
      message: 'Remove this image from drafts before deleting.',
    })
    expect(await deleteSiteAdminMedia(database, storage, postPubImg.id)).toMatchObject({ status: 'referenced' })
    expect(await deleteSiteAdminMedia(database, storage, historicalPostImg.id)).toMatchObject({ status: 'referenced' })

    const unusedFile = join(directory, 'media', `${unused.id}.webp`)
    expect(existsSync(unusedFile)).toBe(true)
    expect(await deleteSiteAdminMedia(database, storage, unused.id)).toEqual({ status: 'success', id: unused.id })
    expect(existsSync(unusedFile)).toBe(false)
    expect(await createMediaStore(database, storage).get(unused.id)).toBeNull()
  })
})
