import { eq, like, or } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { MEDIA_PATH_PREFIX } from '@/lib/routes'
import { extractMediaReferences } from '@/modules/media/server/references'
import type { AdminMediaItem, AdminMediaReference } from '../media'
import { postDrafts, postPublicationMedia, postPublications, postPublished, postRevisions } from './schema'

export type { AdminMediaItem, AdminMediaReference }

export type DeleteMediaResult =
  | { status: 'success'; id: string }
  | { status: 'missing' }
  | { status: 'referenced'; message: string }
  | { status: 'invalid'; message: string }

function addPostReference(
  byMedia: Map<string, Map<string, AdminMediaReference>>,
  mediaId: string,
  postId: string,
  title: string,
) {
  let posts = byMedia.get(mediaId)
  if (!posts) {
    posts = new Map()
    byMedia.set(mediaId, posts)
  }
  let entry = posts.get(postId)
  if (!entry) {
    entry = { postId, title, inDraft: false, inPublished: false, publicationCount: 0 }
    posts.set(postId, entry)
  }
  return entry
}

const draftMediaFilter = or(
  like(postRevisions.body, `%${MEDIA_PATH_PREFIX}%`),
  like(postRevisions.body, '%&%'),
  like(postRevisions.body, '%\\%%'),
  like(postRevisions.coverImage, `%${MEDIA_PATH_PREFIX}%`),
  like(postRevisions.coverImage, '%&%'),
  like(postRevisions.coverImage, '%\\%%'),
)

function extractDraftMediaIds(body: string, coverImage: string) {
  const combined = coverImage.trim() ? `${body}\n\n![](${coverImage.trim()})` : body
  return extractMediaReferences(combined)
}

export async function listPostMediaReferences(database: Pick<AppDatabase, 'select'>) {
  // 调用方常复用同一事务连接，顺序查询避免单连接并发执行告警
  const draftTitles = await database
    .select({
      postId: postDrafts.postId,
      title: postRevisions.title,
    })
    .from(postDrafts)
    .innerJoin(postRevisions, eq(postRevisions.id, postDrafts.revisionId))
  const currentPubRows = await database
    .select({ postId: postPublished.postId, publicationId: postPublished.publicationId })
    .from(postPublished)
  const draftsWithMedia = await database
    .select({
      postId: postDrafts.postId,
      title: postRevisions.title,
      body: postRevisions.body,
      coverImage: postRevisions.coverImage,
    })
    .from(postDrafts)
    .innerJoin(postRevisions, eq(postRevisions.id, postDrafts.revisionId))
    .where(draftMediaFilter)
  const publicationRefs = await database
    .select({
      mediaId: postPublicationMedia.mediaId,
      postId: postPublicationMedia.postId,
      publicationId: postPublicationMedia.publicationId,
      title: postRevisions.title,
    })
    .from(postPublicationMedia)
    .innerJoin(postPublications, eq(postPublications.id, postPublicationMedia.publicationId))
    .innerJoin(postRevisions, eq(postRevisions.id, postPublications.revisionId))

  const titleByPost = new Map(draftTitles.map(draft => [draft.postId, draft.title]))
  const currentPublications = new Map(currentPubRows.map(row => [row.postId, row.publicationId]))
  const byMedia = new Map<string, Map<string, AdminMediaReference>>()

  for (const draft of draftsWithMedia) {
    const refs = extractDraftMediaIds(draft.body, draft.coverImage)
    if (refs.status !== 'success') continue
    for (const mediaId of refs.ids) {
      addPostReference(byMedia, mediaId, draft.postId, draft.title).inDraft = true
    }
  }

  for (const row of publicationRefs) {
    const title = titleByPost.get(row.postId) ?? row.title
    const entry = addPostReference(byMedia, row.mediaId, row.postId, title)
    entry.publicationCount += 1
    if (currentPublications.get(row.postId) === row.publicationId) {
      entry.inPublished = true
    }
  }

  return byMedia
}

export async function findPostMediaBlocker(database: Pick<AppDatabase, 'select'>, id: string): Promise<string | null> {
  const [published] = await database.select({ mediaId: postPublicationMedia.mediaId })
    .from(postPublicationMedia).where(eq(postPublicationMedia.mediaId, id)).limit(1)
  if (published) {
    return 'This image is referenced by published posts and cannot be deleted.'
  }

  const drafts = await database.select({ body: postRevisions.body, coverImage: postRevisions.coverImage })
    .from(postDrafts)
    .innerJoin(postRevisions, eq(postRevisions.id, postDrafts.revisionId))
    .where(draftMediaFilter)
  const inDraft = drafts.some(draft => {
    const refs = extractDraftMediaIds(draft.body, draft.coverImage)
    return refs.status === 'success' && refs.ids.includes(id)
  })
  if (inDraft) {
    return 'Remove this image from drafts before deleting.'
  }

  return null
}
