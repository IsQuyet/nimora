'use server'

import { desc, eq } from 'drizzle-orm'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction } from '@/modules/auth/server/admin-action'
import { mediaAssets } from '../schema'

export type ReadyMediaOption = {
  id: string
  originalName: string
}

export type ListReadyMediaResult =
  | { status: 'success'; items: ReadyMediaOption[] }
  | { status: 'error'; message: string; signInRequired?: boolean }

function withAdminMediaDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

/**
 * 列出已就绪的媒体图片（最近上传优先），供文章封面选择器等管理面板复用。
 */
export async function listReadyMediaAction(): Promise<ListReadyMediaResult> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminMediaDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog: '[media:list] Failed to list ready media assets:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      const rows = await database
        .select({
          id: mediaAssets.id,
          originalName: mediaAssets.originalName,
        })
        .from(mediaAssets)
        .where(eq(mediaAssets.state, 'ready'))
        .orderBy(desc(mediaAssets.createdAt))
        .limit(40)

      return { status: 'success' as const, items: rows }
    },
  )
}
