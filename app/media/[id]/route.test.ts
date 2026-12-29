// @vitest-environment node
import { createHash, randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import sharp from 'sharp'
import { getAdminSession } from '@/modules/auth/server/auth'
import { closeDatabaseConnections, openDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createTestPost, pushTestUpdate } from '@/test/post-commands'
import { createPostStore } from '@/modules/posts/server/store'
import { createTestAdminSession } from '@/test/admin-session'
import { createTestImage } from '@/test/media-fixtures'
import { prepareMediaUpload } from '@/modules/media/server/upload'
import { createMediaStore } from '@/modules/media/server/store'
import { createFileMediaStorage } from '@/modules/media/server/storage'
import { createWritingStore } from '@/modules/posts/server/writing-store'
import { GET } from './route'

vi.mock('next/server', () => ({ connection: vi.fn(async () => {}) }))
vi.mock('@/modules/auth/server/auth', () => ({ getAdminSession: vi.fn() }))

const origin = 'http://localhost:3000'
let shared: SharedTestDatabase
let bytes: Uint8Array
let directory: string
let filename: string

beforeAll(async () => {
  shared = await startSharedTestDatabase()
  filename = shared.url
  bytes = await createTestImage()
})

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-media-read-'))
  await shared.reset()
  vi.stubEnv('DATABASE_URL', filename)
  vi.stubEnv('DATA_DIR', directory)
  vi.mocked(getAdminSession).mockReset().mockResolvedValue(createTestAdminSession())
})

afterEach(async () => {
  await closeDatabaseConnections()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  rmSync(directory, { recursive: true, force: true })
})

afterAll(async () => {
  await shared?.close()
})

async function upload(id: string) {
  const database = await openDatabase(filename)
  try {
    const input = await prepareMediaUpload({ id, originalName: 'tiny.png', declaredType: 'image/png', bytes })
    if (input.status !== 'success') throw new Error('Fixture must be a valid PNG.')
    await createMediaStore(database, createFileMediaStorage(join(directory, 'media'))).upload(input.value)
    const post = await createTestPost(
      createWritingStore(database),
      { title: 'Media post', body: `![tiny](/media/${id})` },
      { visibility: 'private' },
    )
    return { post, media: input.value }
  } finally { await database.close() }
}

function mediaRequest(id: string, etag?: string) {
  return new Request(`${origin}/media/${id}`, { headers: etag ? { 'if-none-match': etag } : undefined })
}

describe('媒体公开读取 Route Handler', () => {
  it('发布前匿名不可读，管理员可读取处理后的图片', async () => {
    const id = randomUUID()
    const { media } = await upload(id)
    vi.mocked(getAdminSession).mockResolvedValueOnce(null)
    const anonymous = await GET(mediaRequest(id), { params: Promise.resolve({ id }) })
    expect(anonymous.status).toBe(404)
    expect((await anonymous.arrayBuffer()).byteLength).toBe(0)
    const admin = await GET(mediaRequest(id), { params: Promise.resolve({ id }) })
    expect(admin.status).toBe(200)
    expect(admin.headers.get('cache-control')).toBe('private, no-store')
    expect(Buffer.from(await admin.arrayBuffer())).toEqual(Buffer.from(media.bytes))
  })

  it('公开后可匿名读取无源元数据的 WebP，ETag 对应实际存储字节', async () => {
    const id = randomUUID()
    const { post, media } = await upload(id)
    const database = await openDatabase(filename)
    try { await createPostStore(database).setVisibility(post.id, 'public') } finally { await database.close() }
    vi.mocked(getAdminSession).mockResolvedValue(null)
    const response = await GET(mediaRequest(id), { params: Promise.resolve({ id }) })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/webp')
    expect(response.headers.get('content-disposition')).toBe('inline')
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('cross-origin-resource-policy')).toBe('same-origin')
    expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    const output = Buffer.from(await response.arrayBuffer())
    expect(output).toEqual(Buffer.from(media.bytes))
    expect(response.headers.get('etag')).toBe(`"${createHash('sha256').update(output).digest('hex')}"`)
    expect(await sharp(output).ensureAlpha().raw().toBuffer()).toEqual(await sharp(bytes).ensureAlpha().raw().toBuffer())
    const cached = await GET(mediaRequest(id, response.headers.get('etag') ?? undefined), { params: Promise.resolve({ id }) })
    expect(cached.status).toBe(304)
    expect(await cached.text()).toBe('')
  })

  it('新版本移除图片后仅保留历史引用保护，匿名请求不再暴露已撤下图片', async () => {
    const id = randomUUID()
    const { post } = await upload(id)
    const database = await openDatabase(filename)
    try {
      const store = createPostStore(database)
      const writer = createWritingStore(database)
      const pub = await store.setVisibility(post.id, 'public')
      if (pub.status !== 'success') throw new Error('Expected public visibility')
      await pushTestUpdate(writer, pub.value, { title: post.title, body: 'No image' })
    } finally { await database.close() }
    vi.mocked(getAdminSession).mockResolvedValue(null)
    expect((await GET(mediaRequest(id), { params: Promise.resolve({ id }) })).status).toBe(404)
  })

  it('缺失、不完整或无效媒体保持一致的 404', async () => {
    const id = randomUUID()
    const database = await openDatabase(filename)
    const incomplete = await prepareMediaUpload({ id, originalName: 'tiny.png', declaredType: 'image/png', bytes })
    if (incomplete.status !== 'success') throw new Error('Fixture must be a valid PNG.')
    try {
      await createMediaStore(database, { async put() { return 'created' }, async read() { return null }, async remove() {} }).upload(incomplete.value)
    } finally { await database.close() }
    const missing = await GET(mediaRequest(randomUUID()), { params: Promise.resolve({ id: randomUUID() }) })
    const invalid = await GET(mediaRequest('not-a-uuid'), { params: Promise.resolve({ id: 'not-a-uuid' }) })
    const absentFile = await GET(mediaRequest(id), { params: Promise.resolve({ id }) })
    expect(missing.status).toBe(404)
    expect(invalid.status).toBe(404)
    expect(absentFile.status).toBe(404)
  })
})
