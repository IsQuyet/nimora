import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, gt, inArray } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { extractMediaReferences } from '@/modules/media/server/references'
import { mediaAssets } from '@/modules/media/server/schema'
import {
  derivePostExcerpt,
  MAX_POST_VERSIONS,
  normalizePostContent,
  samePostContent,
  todayArticleDate,
  type PostContent,
  type PostContentInput,
  type PostVersion,
  type PostVisibility,
  type PublicPost,
  type ServerPost,
} from '../model'
import { extractPostLinkIds } from './links'
import { postLinks, posts, postVersionMedia, postVersions } from './schema'

export type PostDatabase = Pick<AppDatabase, 'select' | 'insert' | 'update' | 'delete'>
export type PostTransaction = Parameters<Parameters<AppDatabase['transaction']>[0]>[0]

export function contentOf(content: PostContentInput): PostContent {
  return normalizePostContent(content)
}

export class InvalidPublicationMediaError extends Error {}

export async function resolveReferencedMediaIds(
  database: PostTransaction,
  body: string,
  coverImage = '',
): Promise<string[]> {
  const combinedSource = coverImage.trim() ? `${body}\n\n![](${coverImage.trim()})` : body
  const references = extractMediaReferences(combinedSource)
  if (references.status === 'invalid') throw new InvalidPublicationMediaError(references.message)
  for (let offset = 0; offset < references.ids.length; offset += 500) {
    const batch = references.ids.slice(offset, offset + 500)
    // 按 ID 顺序加共享锁，防止与并发删除媒体形成 TOCTOU 竞态
    const assets = await database
      .select({ id: mediaAssets.id, state: mediaAssets.state })
      .from(mediaAssets)
      .where(inArray(mediaAssets.id, batch))
      .orderBy(asc(mediaAssets.id))
      .for('share')
    if (assets.length !== batch.length || assets.some(asset => asset.state !== 'ready')) {
      throw new InvalidPublicationMediaError('Upload or repair every referenced image before saving.')
    }
  }
  return references.ids
}

export async function refreshPostLinks(
  database: PostTransaction,
  postId: string,
  body: string,
): Promise<void> {
  const linkIds = extractPostLinkIds(body, postId)
  await database.delete(postLinks).where(eq(postLinks.postId, postId))
  if (linkIds.length === 0) return
  await database
    .insert(postLinks)
    .values(linkIds.map((targetPostId, position) => ({ postId, targetPostId, position })))
    .onConflictDoNothing()
}

export async function getServerPost(database: Pick<AppDatabase, 'select'>, id: string): Promise<ServerPost | null> {
  const [row] = await database
    .select({
      id: posts.id,
      visibility: posts.visibility,
      currentVersionId: postVersions.id,
      writeGeneration: posts.writeGeneration,
      createdAt: posts.createdAt,
      updatedAt: posts.updatedAt,
      title: postVersions.title,
      date: postVersions.date,
      body: postVersions.body,
      category: postVersions.category,
      tags: postVersions.tags,
      coverImage: postVersions.coverImage,
    })
    .from(posts)
    .innerJoin(postVersions, eq(postVersions.id, posts.currentVersionId))
    .where(eq(posts.id, id))
    .limit(1)
  return row ?? null
}

export async function getPublicPost(database: Pick<AppDatabase, 'select'>, id: string): Promise<PublicPost | null> {
  const post = await getServerPost(database, id)
  if (!post || post.visibility !== 'public') return null
  return {
    ...post,
    visibility: 'public',
    date: post.date ?? post.createdAt.slice(0, 10),
    excerpt: derivePostExcerpt(post.body),
  }
}

export async function getCurrentVersionSeq(
  database: Pick<AppDatabase, 'select'>,
  postId: string,
): Promise<number> {
  const [row] = await database
    .select({ seq: postVersions.seq })
    .from(postVersions)
    .where(eq(postVersions.postId, postId))
    .orderBy(desc(postVersions.seq))
    .limit(1)
  return row?.seq ?? 0
}

export async function pruneExcessVersions(
  database: PostTransaction,
  postId: string,
  maxKeep: number = MAX_POST_VERSIONS,
): Promise<number> {
  const rows = await database
    .select({ id: postVersions.id, seq: postVersions.seq })
    .from(postVersions)
    .where(eq(postVersions.postId, postId))
    .orderBy(desc(postVersions.seq))

  if (rows.length <= maxKeep) return 0
  const obsoleteIds = rows.slice(maxKeep).map(row => row.id)
  await database
    .delete(postVersions)
    .where(and(eq(postVersions.postId, postId), inArray(postVersions.id, obsoleteIds)))
  return obsoleteIds.length
}

/** 创建全新服务器文章与首版内容。 */
export async function createServerPost(
  database: PostTransaction,
  id: string,
  input: PostContentInput,
  visibility: PostVisibility = 'public',
): Promise<ServerPost> {
  const now = new Date().toISOString()
  const normalized = contentOf(input)
  const effectiveDate = visibility === 'public' ? (normalized.date ?? todayArticleDate()) : normalized.date
  const mediaIds = await resolveReferencedMediaIds(database, normalized.body, normalized.coverImage)
  const versionId = randomUUID()

  await database.insert(posts).values({
    id,
    visibility,
    currentVersionId: null,
    writeGeneration: 1,
    createdAt: now,
    updatedAt: now,
  })

  await database.insert(postVersions).values({
    id: versionId,
    postId: id,
    seq: 1,
    title: normalized.title,
    date: effectiveDate,
    body: normalized.body,
    category: normalized.category,
    tags: normalized.tags,
    coverImage: normalized.coverImage,
    createdAt: now,
  })

  await database.update(posts).set({ currentVersionId: versionId }).where(eq(posts.id, id))

  if (mediaIds.length > 0) {
    await database
      .insert(postVersionMedia)
      .values(mediaIds.map(mediaId => ({ postId: id, versionId, mediaId })))
      .onConflictDoNothing()
  }

  await refreshPostLinks(database, id, normalized.body)

  return {
    id,
    visibility,
    currentVersionId: versionId,
    writeGeneration: 1,
    createdAt: now,
    updatedAt: now,
    ...normalized,
    date: effectiveDate,
  }
}

/** 更新已有服务器文章：保留原身份与可见性，未指定日期继承原日期，内容无变化时不生成冗余版本。 */
export async function updateServerPost(
  database: PostTransaction,
  current: ServerPost,
  input: PostContentInput,
): Promise<{ post: ServerPost; versionCreated: boolean }> {
  const normalized = contentOf(input)
  const inheritedDate =
    normalized.date ??
    current.date ??
    (current.visibility === 'public' ? todayArticleDate() : null)
  const nextContent: PostContent = {
    ...normalized,
    date: inheritedDate,
  }

  if (samePostContent(current, nextContent)) {
    return { post: current, versionCreated: false }
  }

  const now = new Date().toISOString()
  const mediaIds = await resolveReferencedMediaIds(database, nextContent.body, nextContent.coverImage)
  const nextSeq = (await getCurrentVersionSeq(database, current.id)) + 1
  const versionId = randomUUID()
  const nextGeneration = current.writeGeneration + 1

  await database.insert(postVersions).values({
    id: versionId,
    postId: current.id,
    seq: nextSeq,
    title: nextContent.title,
    date: nextContent.date,
    body: nextContent.body,
    category: nextContent.category,
    tags: nextContent.tags,
    coverImage: nextContent.coverImage,
    createdAt: now,
  })

  await database
    .update(posts)
    .set({
      currentVersionId: versionId,
      writeGeneration: nextGeneration,
      updatedAt: now,
    })
    .where(eq(posts.id, current.id))

  if (mediaIds.length > 0) {
    await database
      .insert(postVersionMedia)
      .values(mediaIds.map(mediaId => ({ postId: current.id, versionId, mediaId })))
      .onConflictDoNothing()
  }

  await refreshPostLinks(database, current.id, nextContent.body)
  await pruneExcessVersions(database, current.id, MAX_POST_VERSIONS)

  return {
    post: {
      id: current.id,
      visibility: current.visibility,
      currentVersionId: versionId,
      writeGeneration: nextGeneration,
      createdAt: current.createdAt,
      updatedAt: now,
      ...nextContent,
    },
    versionCreated: true,
  }
}

/** 截断式回退：将目标版本设为当前版本并删除其之后的所有较新版本。 */
export async function truncateToVersion(
  database: PostTransaction,
  current: ServerPost,
  target: PostVersion,
): Promise<ServerPost> {
  if (target.id === current.currentVersionId) {
    return current
  }

  const now = new Date().toISOString()
  const nextGeneration = current.writeGeneration + 1
  let effectiveDate = target.date

  // 若文章处于公开状态而回退到的早期版本未填写日期，则补全当天日期（触发器仅允许 NULL -> date）
  if (current.visibility === 'public' && effectiveDate === null) {
    effectiveDate = todayArticleDate()
    await database
      .update(postVersions)
      .set({ date: effectiveDate })
      .where(and(eq(postVersions.postId, current.id), eq(postVersions.id, target.id)))
  }

  await database
    .update(posts)
    .set({
      currentVersionId: target.id,
      writeGeneration: nextGeneration,
      updatedAt: now,
    })
    .where(eq(posts.id, current.id))

  // 删除目标版本之后产生的所有较新版本（post_version_media 自动级联清除）
  await database
    .delete(postVersions)
    .where(and(eq(postVersions.postId, current.id), gt(postVersions.seq, target.seq)))

  await refreshPostLinks(database, current.id, target.body)

  return {
    id: current.id,
    visibility: current.visibility,
    currentVersionId: target.id,
    writeGeneration: nextGeneration,
    createdAt: current.createdAt,
    updatedAt: now,
    title: target.title,
    date: effectiveDate,
    body: target.body,
    category: target.category,
    tags: target.tags,
    coverImage: target.coverImage,
  }
}

/** 仅当媒体被公开文章的当前版本引用时允许匿名访问；私有文章与历史版本绝不暴露。 */
export async function isMediaPublished(
  database: Pick<AppDatabase, 'select'>,
  mediaId: string,
): Promise<boolean> {
  const [row] = await database
    .select({ mediaId: postVersionMedia.mediaId })
    .from(postVersionMedia)
    .innerJoin(
      posts,
      and(
        eq(posts.id, postVersionMedia.postId),
        eq(posts.currentVersionId, postVersionMedia.versionId),
        eq(posts.visibility, 'public'),
      ),
    )
    .where(eq(postVersionMedia.mediaId, mediaId))
    .limit(1)
  return row !== undefined
}
