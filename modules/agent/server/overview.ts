import 'server-only'
import { redirect } from 'next/navigation'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { withAdmin } from '@/modules/auth/server/admin'
import { createGalleryStore } from '@/modules/gallery/server/store'
import { createConfiguredMediaStorage } from '@/modules/media/server/storage'
import { getMediaStorageSettingsView } from '@/modules/media/server/storage-settings'
import { createPostStore } from '@/modules/posts/server/store'
import { listSiteAdminMedia } from '@/modules/site/server/media-admin'
import { getAgentSettingsData } from './provider-store'

/** 单次鉴权与单数据库连接顺序加载 /admin 仪表盘聚合数据，避免并发连接竞争 PGlite 事务。 */
export async function getAdminOverviewData() {
  const result = await withAdmin(() =>
    withDatabase(async database => {
      const posts = await createPostStore(database).listPosts()
      const galleryItems = await createGalleryStore(database).listAll()
      const storageSettings = await getMediaStorageSettingsView(database)
      const storage = await createConfiguredMediaStorage(database)
      const mediaItems = await listSiteAdminMedia(database, storage)
      const agentSettings = await getAgentSettingsData(database)
      return {
        posts,
        galleryItems,
        mediaCount: mediaItems.length,
        storageSettings,
        agentSettings,
      }
    }),
  )
  if (!result.authorized) redirect(routes.admin.login)
  return result.value
}
