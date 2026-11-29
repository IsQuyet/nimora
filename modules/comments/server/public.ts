import 'server-only'
import { withDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import type { PublicCommentThread } from '../model'
import { createCommentStore } from './store'

/**
 * 公开阅读页 SSR 阶段拉取已精选公开（published）评论线程；不读取用户会话，保持公开页面可缓存。
 */
export async function getPublishedCommentsForPost(postId: string): Promise<PublicCommentThread[]> {
  if (!isDatabaseConfigured()) return []
  try {
    return await withDatabase(database => createCommentStore(database).listVisibleForPost(postId))
  } catch {
    return []
  }
}
