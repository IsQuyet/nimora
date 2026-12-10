import 'server-only'
import { count, eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { getAgentSettingsData } from '@/modules/agent/server/provider-store'
import { withAdmin } from '@/modules/auth/server/admin'
import { postComments } from '@/modules/comments/server/schema'
import { createGalleryStore } from '@/modules/gallery/server/store'
import { mediaAssets } from '@/modules/media/server/schema'
import { getMediaStorageSettingsView } from '@/modules/media/server/storage-settings'
import { createPostStore } from '@/modules/posts/server/store'

/** 单次鉴权与单数据库连接顺序加载 /admin 仪表盘聚合数据，避免并发连接竞争 PGlite 事务。 */
export async function getAdminOverviewData() {
  const result = await withAdmin(() =>
    withDatabase(async database => {
      const posts = await createPostStore(database).listPosts()
      const galleryItems = await createGalleryStore(database).listAll()
      const storageSettings = await getMediaStorageSettingsView(database)
      const [mediaCountRow] = await database
        .select({ total: count() })
        .from(mediaAssets)
        .where(eq(mediaAssets.state, 'ready'))
      const [pendingCommentRow] = await database
        .select({ total: count() })
        .from(postComments)
        .where(eq(postComments.status, 'pending'))
      const agentSettings = await getAgentSettingsData(database)
      return {
        posts,
        galleryItems,
        mediaCount: Number(mediaCountRow?.total ?? 0),
        pendingCommentCount: Number(pendingCommentRow?.total ?? 0),
        storageSettings,
        agentSettings,
      }
    }),
  )
  if (!result.authorized) redirect(routes.login)
  return result.value
}
