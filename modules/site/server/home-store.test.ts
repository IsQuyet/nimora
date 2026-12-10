// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createGalleryStore } from '@/modules/gallery/server/store'
import { createFileMediaStorage } from '@/modules/media/server/storage'
import { createMediaStore } from '@/modules/media/server/store'
import { prepareMediaUpload } from '@/modules/media/server/upload'
import { createWritingStore } from '@/modules/posts/server/writing-store'
import { createTestImage } from '@/test/media-fixtures'
import { createTestDraft, publishTestDraft } from '@/test/post-commands'
import { parseSiteConfigBundle, serializeSiteConfigBundle } from '../site-model'
import { createHomeStore } from './home-store'
import { createSiteStore } from './site-store'

const SAMPLE_PROJECTS = [
  { id: 'proj-1', name: 'Project One', description: 'Desc 1', link: 'https://example.com/1', video: '' },
]
const SAMPLE_EXPERIENCE = [
  { id: 'exp-1', company: 'Company One', title: 'Engineer', start: '2024', end: 'Present', link: 'https://example.com' },
]

let shared: SharedTestDatabase
let directory: string
let database: ManagedDatabase

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-home-store-'))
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

async function createPublishedPhoto(title: string) {
  const bytes = await createTestImage()
  const prepared = await prepareMediaUpload({
    id: randomUUID(),
    originalName: `${title}.png`,
    declaredType: 'image/png',
    bytes,
  })
  if (prepared.status !== 'success') throw new Error(prepared.message)
  const storage = createFileMediaStorage(join(directory, 'media'))
  const uploaded = await createMediaStore(database, storage).upload(prepared.value)
  if (uploaded.status !== 'success') throw new Error('Expected upload to succeed.')
  const saved = await createGalleryStore(database).save({
    mediaId: uploaded.value.id,
    title,
    caption: '',
    location: '',
    takenAt: null,
    status: 'published',
  })
  if (saved.status !== 'success') throw new Error('Expected gallery publish to succeed.')
  return saved.item
}

describe('首页独立策展存储', () => {
  it('未配置时使用默认顺序，无公开画廊或条目时不显示空区块', async () => {
    const store = createHomeStore(database)
    const emptyData = await store.getPublicHomepage()
    expect(emptyData.writing.section.visible).toBe(true)
    expect(emptyData.writing.section.sourceMode).toBe('latest')
    expect(emptyData.sections).toEqual([])

    await createSiteStore(database).saveConfig({
      site: { name: 'Test', description: '' },
      profile: { name: 'Tester', role: '', description: '', email: '', socialLinks: [] },
      projects: SAMPLE_PROJECTS,
      workExperience: SAMPLE_EXPERIENCE,
    })
    const seededData = await store.getPublicHomepage()
    expect(seededData.sections.map(entry => entry.section.sectionKey)).toEqual(['projects', 'experience'])
  })

  it('支持区块开关、全宽区块重排、手动精选与静态条目显隐', async () => {
    await createSiteStore(database).saveConfig({
      site: { name: 'Test', description: '' },
      profile: { name: 'Tester', role: '', description: '', email: '', socialLinks: [] },
      projects: SAMPLE_PROJECTS,
      workExperience: SAMPLE_EXPERIENCE,
    })
    const writer = createWritingStore(database)
    const postA = await publishTestDraft(writer, await createTestDraft(writer, { title: 'Post A', description: '', body: 'A' }))
    const postB = await publishTestDraft(writer, await createTestDraft(writer, { title: 'Post B', description: '', body: 'B' }))

    const photo1 = await createPublishedPhoto('Photo 1')
    const photo2 = await createPublishedPhoto('Photo 2')

    const home = createHomeStore(database)
    await home.saveConfig({
      sections: [
        {
          sectionKey: 'writing',
          title: 'Featured writing',
          visible: true,
          sortOrder: 0,
          sourceMode: 'manual',
          maxItems: 4,
          items: [
            { itemKind: 'post', itemId: postA.id, visible: true },
            { itemKind: 'post', itemId: postB.id, visible: false },
          ],
        },
        {
          sectionKey: 'projects',
          title: 'Projects',
          visible: true,
          sortOrder: 1,
          sourceMode: 'manual',
          maxItems: 6,
          items: SAMPLE_PROJECTS.map(project => ({ itemKind: 'project', itemId: project.id, visible: true })),
        },
        {
          sectionKey: 'gallery',
          title: 'Selected frames',
          visible: true,
          sortOrder: 2,
          sourceMode: 'manual',
          maxItems: 6,
          items: [
            { itemKind: 'gallery', itemId: photo1.id, visible: true },
            { itemKind: 'gallery', itemId: photo2.id, visible: true },
          ],
        },
        {
          sectionKey: 'experience',
          title: 'Work experience',
          visible: false,
          sortOrder: 3,
          sourceMode: 'manual',
          maxItems: 6,
          items: SAMPLE_EXPERIENCE.map(job => ({ itemKind: 'experience', itemId: job.id, visible: true })),
        },
      ],
    })

    const initialPublic = await home.getPublicHomepage()
    expect(initialPublic.writing.section.title).toBe('Featured writing')
    expect(initialPublic.writing.posts.map(post => post.id)).toEqual([postA.id])
    expect(initialPublic.sections.map(entry => entry.section.sectionKey)).toEqual(['projects', 'gallery'])
    const gallerySection = initialPublic.sections.find(entry => entry.section.sectionKey === 'gallery')
    expect(gallerySection?.items.map(item => item.id)).toEqual([photo1.id, photo2.id])

    // 当某个已上首页的画廊条目被转回草稿，首页自动过滤而不泄漏草稿，但后台保留提示状态。
    await createGalleryStore(database).setStatus(photo1.id, 'draft')
    const afterUnpublish = await home.getPublicHomepage()
    const filteredGallery = afterUnpublish.sections.find(entry => entry.section.sectionKey === 'gallery')
    expect(filteredGallery?.items.map(item => item.id)).toEqual([photo2.id])

    const adminState = await home.getAdminHomepage()
    const adminGallerySection = adminState.sections.find(section => section.sectionKey === 'gallery')
    expect(adminGallerySection?.items.find(item => item.itemId === photo1.id)?.available).toBe(false)
  })

  it('站点配置空库返回中立默认值，保存与 JSON 导出导入后完整读写并保持条目顺序', async () => {
    const store = createSiteStore(database)
    const initial = await store.getConfig()
    expect(initial.site.name).toBe('Nimora')
    expect(initial.projects).toEqual([])
    expect(initial.workExperience).toEqual([])

    await store.saveConfig({
      site: {
        name: 'Quyet Studio',
        description: 'Notes and software.',
      },
      profile: {
        name: 'Quyet',
        role: 'Engineer',
        description: 'Building calm tools.',
        email: 'hi@example.com',
        socialLinks: [{ label: 'GitHub', link: 'https://github.com/IsQuyet/nimora' }],
      },
      projects: [
        { id: 'proj-b', name: 'Beta', description: 'Second', link: '/blog', video: '' },
        { id: 'proj-a', name: 'Alpha', description: 'First', link: 'https://example.com', video: '' },
      ],
      workExperience: [
        { id: 'exp-1', company: 'Lab', title: 'Builder', start: '2024', end: 'Present', link: 'https://example.com' },
      ],
    })

    const saved = await store.getConfig()
    expect(saved.site.name).toBe('Quyet Studio')
    expect(saved.profile.socialLinks).toHaveLength(1)
    expect(saved.projects.map(item => item.id)).toEqual(['proj-b', 'proj-a'])
    expect(saved.workExperience.map(item => item.id)).toEqual(['exp-1'])

    const exported = serializeSiteConfigBundle(saved)
    const reparsed = parseSiteConfigBundle(exported)
    expect(reparsed.status).toBe('success')
    if (reparsed.status === 'success') {
      expect(reparsed.value).toEqual(saved)
    }
  })
})
