import 'server-only'
import { count, eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { listRecentAgentRuns } from '@/modules/agent/server/usage-store'
import { withAdmin } from '@/modules/auth/server/admin'
import { user } from '@/modules/auth/server/schema'
import { postComments } from '@/modules/comments/server/schema'
import { createGalleryStore } from '@/modules/gallery/server/store'
import { listModelConfigs, listProviders } from '@/modules/llm/server/runtime'
import { mediaAssets } from '@/modules/media/server/schema'
import { getMediaStorageSettingsView } from '@/modules/media/server/storage'
import { createPostStore } from '@/modules/posts/server/store'
import { getSystemSecurityData } from './security'

/** 单次鉴权与单数据库连接顺序加载 /admin 仪表盘聚合数据，避免并发连接竞争 PGlite 事务。 */
export async function getAdminOverviewData() {
  const result = await withAdmin(() =>
    withDatabase(async database => {
      const posts = await createPostStore(database).listPosts()
      const galleryItems = await createGalleryStore(database).listAll()
      const storageSettings = await getMediaStorageSettingsView(database)
      const systemSecurity = await getSystemSecurityData(database)
      const [mediaCountRow] = await database
        .select({ total: count() })
        .from(mediaAssets)
        .where(eq(mediaAssets.state, 'ready'))
      const [totalCommentRow] = await database.select({ total: count() }).from(postComments)
      const [pendingCommentRow] = await database
        .select({ total: count() })
        .from(postComments)
        .where(eq(postComments.status, 'pending'))
      const [userCountRow] = await database.select({ total: count() }).from(user)
      const providers = await listProviders(database)
      const models = await listModelConfigs(database)
      const recentRuns = await listRecentAgentRuns(database, 5)
      return {
        posts,
        galleryItems,
        mediaCount: Number(mediaCountRow?.total ?? 0),
        totalCommentCount: Number(totalCommentRow?.total ?? 0),
        pendingCommentCount: Number(pendingCommentRow?.total ?? 0),
        userCount: Number(userCountRow?.total ?? 0),
        storageSettings,
        systemSecurity,
        providers,
        models,
        recentRuns,
      }
    }),
  )
  if (!result.authorized) redirect(routes.login)
  return result.value
}
