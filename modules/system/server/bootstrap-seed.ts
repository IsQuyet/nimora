import { existsSync, readFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import type { AppDatabase } from '@/lib/server/database'
import { galleryIdSchema } from '@/modules/gallery/model'
import { galleryItems } from '@/modules/gallery/server/schema'
import { createGalleryStore, type SeedGalleryInput } from '@/modules/gallery/server/store'
import { mediaIdSchema } from '@/modules/media/model'
import { createConfiguredMediaStorage, hasConfiguredMediaStorage, type MediaStorage } from '@/modules/media/server/storage'
import { createMediaStore } from '@/modules/media/server/store'
import { prepareMediaUpload } from '@/modules/media/server/upload'
import { readBlogMarkdownDirectory } from '@/modules/posts/server/directory-import'
import { posts } from '@/modules/posts/server/schema'
import { importPublishedPosts } from '@/modules/posts/server/store'
import { siteEntries, siteSettings } from '@/modules/site/server/schema'
import { createSiteStore } from '@/modules/site/server/site-store'
import { parseSiteConfigBundle } from '@/modules/site/site-model'
import type { BootstrapSeedState } from '../model'
import { systemBootstrapState } from './schema'

export const GALLERY_SEED_FORMAT = 'nimora-gallery/v1'
const BOOTSTRAP_STATE_KEY = 'default'

const galleryManifestEntrySchema = z.object({
  id: galleryIdSchema,
  mediaId: mediaIdSchema,
  file: z.string().trim().min(1),
  title: z.string().trim().min(1).max(160),
  caption: z.string().trim().max(1000).default(''),
  location: z.string().trim().max(120).default(''),
  takenAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null),
  status: z.literal('published').default('published'),
}).strict()

const galleryManifestSchema = z.object({
  format: z.literal(GALLERY_SEED_FORMAT).default(GALLERY_SEED_FORMAT),
  items: z.array(galleryManifestEntrySchema).max(50),
}).strict()

function inferImageMimeType(filename: string) {
  switch (extname(filename).toLowerCase()) {
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    default:
      throw new Error(`Unsupported gallery seed image extension: ${filename}`)
  }
}

async function getBootstrapState(database: AppDatabase): Promise<BootstrapSeedState> {
  const [row] = await database
    .select()
    .from(systemBootstrapState)
    .where(eq(systemBootstrapState.key, BOOTSTRAP_STATE_KEY))
    .limit(1)
  return {
    coreSeededAt: row?.coreSeededAt ?? null,
    gallerySeededAt: row?.gallerySeededAt ?? null,
  }
}

async function saveBootstrapState(database: AppDatabase, state: BootstrapSeedState): Promise<void> {
  const now = new Date().toISOString()
  await database
    .insert(systemBootstrapState)
    .values({
      key: BOOTSTRAP_STATE_KEY,
      coreSeededAt: state.coreSeededAt,
      gallerySeededAt: state.gallerySeededAt,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: systemBootstrapState.key,
      set: {
        coreSeededAt: state.coreSeededAt,
        gallerySeededAt: state.gallerySeededAt,
        updatedAt: now,
      },
    })
}

export type BootstrapSeedOptions = {
  root?: string
  canSeedGallery?: boolean
  storage?: MediaStorage
}

export type BootstrapSeedResult = {
  coreSeeded: boolean
  gallerySeeded: boolean
  importedPosts: number
  importedGallery: number
}

/**
 * 面对首次初始化的空库一次性灌入 `content/` 中的默认站点配置、示例文章与示例画廊。
 * 已记下标记或已有真实数据时直接跳过，确保后台删改后的内容不会再复活。
 */
export async function bootstrapDatabaseSeed(
  database: AppDatabase,
  options: BootstrapSeedOptions = {},
): Promise<BootstrapSeedResult> {
  const root = options.root ?? process.cwd()
  const canSeedGallery = options.canSeedGallery ?? await hasConfiguredMediaStorage(database)
  const siteStore = createSiteStore(database)
  let seedState = await getBootstrapState(database)

  let coreSeeded = false
  let importedPosts = 0

  if (seedState.coreSeededAt === null) {
    const existingPostRows = await database.select({ id: posts.id }).from(posts).limit(1)
    const existingSettingRows = await database.select({ key: siteSettings.key }).from(siteSettings).limit(1)
    const existingEntryRows = await database.select({ id: siteEntries.id }).from(siteEntries).limit(1)

    const hasExistingCoreData =
      existingPostRows.length > 0 || existingSettingRows.length > 0 || existingEntryRows.length > 0

    if (!hasExistingCoreData) {
      const siteFile = join(/* turbopackIgnore: true */ root, 'content', 'site.json')
      if (existsSync(/* turbopackIgnore: true */ siteFile)) {
        const parsedSite = parseSiteConfigBundle(readFileSync(/* turbopackIgnore: true */ siteFile, 'utf8'))
        if (parsedSite.status === 'invalid') {
          throw new Error(`content/site.json: ${parsedSite.message}`)
        }
        await siteStore.saveConfig(parsedSite.value)
      }

      const blogDirectory = join(/* turbopackIgnore: true */ root, 'content', 'blog')
      if (existsSync(/* turbopackIgnore: true */ blogDirectory)) {
        const blogPosts = readBlogMarkdownDirectory(blogDirectory)
        if (blogPosts.length > 0) {
          const result = await importPublishedPosts(database, blogPosts)
          importedPosts = result.imported
        }
      }
      coreSeeded = true
    }

    seedState = { ...seedState, coreSeededAt: new Date().toISOString() }
    await saveBootstrapState(database, seedState)
  }

  let gallerySeeded = false
  let importedGallery = 0

  if (canSeedGallery && seedState.gallerySeededAt === null) {
    const existingGallery = await database.select({ id: galleryItems.id }).from(galleryItems).limit(1)
    if (existingGallery.length === 0) {
      const manifestPath = join(/* turbopackIgnore: true */ root, 'content', 'gallery', 'gallery.json')
      if (existsSync(/* turbopackIgnore: true */ manifestPath)) {
        const manifest = galleryManifestSchema.parse(
          JSON.parse(readFileSync(/* turbopackIgnore: true */ manifestPath, 'utf8')),
        )
        const storage = options.storage ?? await createConfiguredMediaStorage(database)
        const mediaStore = createMediaStore(database, storage)
        const galleryStore = createGalleryStore(database)
        const seedItems: SeedGalleryInput[] = []

        for (const entry of manifest.items) {
          const imagePath = join(/* turbopackIgnore: true */ root, 'content', 'gallery', entry.file)
          const rawBytes = new Uint8Array(readFileSync(/* turbopackIgnore: true */ imagePath))
          const prepared = await prepareMediaUpload({
            id: entry.mediaId,
            originalName: entry.file,
            declaredType: inferImageMimeType(entry.file),
            bytes: rawBytes,
          })
          if (prepared.status === 'invalid') {
            throw new Error(`content/gallery/${entry.file}: ${prepared.message}`)
          }

          const uploaded = await mediaStore.upload(prepared.value)
          if (uploaded.status === 'conflict') {
            throw new Error(`Media seed conflict for ${entry.mediaId}.`)
          }

          seedItems.push({
            id: entry.id,
            mediaId: uploaded.value.id,
            title: entry.title,
            caption: entry.caption,
            location: entry.location,
            takenAt: entry.takenAt,
          })
        }

        importedGallery = await galleryStore.seedPublished(seedItems)
        gallerySeeded = importedGallery > 0
      }
    }

    seedState = { ...seedState, gallerySeededAt: new Date().toISOString() }
    await saveBootstrapState(database, seedState)
  }

  return { coreSeeded, gallerySeeded, importedPosts, importedGallery }
}
