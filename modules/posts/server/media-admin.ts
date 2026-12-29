import { eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import type { AdminMediaItem, AdminMediaReference } from '../media'
import { posts, postVersionMedia, postVersions } from './schema'

export type { AdminMediaItem, AdminMediaReference }

export type DeleteMediaResult =
  | { status: 'success'; id: string }
  | { status: 'missing' }
  | { status: 'referenced'; message: string }
  | { status: 'invalid'; message: string }

export async function listPostMediaReferences(database: Pick<AppDatabase, 'select'>) {
  const rows = await database
    .select({
      mediaId: postVersionMedia.mediaId,
      postId: postVersionMedia.postId,
      versionId: postVersionMedia.versionId,
      visibility: posts.visibility,
      currentVersionId: posts.currentVersionId,
      currentTitle: postVersions.title,
    })
    .from(postVersionMedia)
    .innerJoin(posts, eq(posts.id, postVersionMedia.postId))
    .innerJoin(postVersions, eq(postVersions.id, posts.currentVersionId))

  const byMedia = new Map<string, Map<string, AdminMediaReference>>()

  for (const row of rows) {
    let postsMap = byMedia.get(row.mediaId)
    if (!postsMap) {
      postsMap = new Map()
      byMedia.set(row.mediaId, postsMap)
    }
    let entry = postsMap.get(row.postId)
    if (!entry) {
      const created: AdminMediaReference = {
        postId: row.postId,
        title: row.currentTitle,
        visibility: row.visibility,
        inCurrentVersion: false,
        versionCount: 0,
      }
      postsMap.set(row.postId, created)
      entry = created
    }
    entry.versionCount += 1
    if (row.versionId === row.currentVersionId) {
      entry.inCurrentVersion = true
    }
  }

  return byMedia
}

/** 只要媒体被任意保留版本（当前或可回退历史版本、公开或私有）引用，即阻止物理删除。 */
export async function findPostMediaBlocker(
  database: Pick<AppDatabase, 'select'>,
  id: string,
): Promise<string | null> {
  const [ref] = await database
    .select({
      visibility: posts.visibility,
      isCurrent: posts.currentVersionId,
      versionId: postVersionMedia.versionId,
    })
    .from(postVersionMedia)
    .innerJoin(posts, eq(posts.id, postVersionMedia.postId))
    .where(eq(postVersionMedia.mediaId, id))
    .limit(1)

  if (!ref) return null
  if (ref.visibility === 'public' && ref.isCurrent === ref.versionId) {
    return 'This image is referenced by a public post and cannot be deleted.'
  }
  return 'This image is referenced by a post or its retained version history and cannot be deleted.'
}
