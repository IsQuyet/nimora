'use server'

import { revalidatePath } from 'next/cache'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { runAdminAction } from '@/modules/auth/server/admin-action'
import { withAdmin } from '@/modules/auth/server/admin'
import type { MediaStorageSettingsInput, MediaStorageSettingsView } from '../../model'
import {
  saveMediaStorageSettings,
  testMediaStorageConnection,
  type MediaStorageConnectionResult,
} from '../storage-settings'

export type SaveMediaStorageResult =
  | { status: 'success'; settings: MediaStorageSettingsView }
  | { status: 'error'; message: string; signInRequired?: boolean }

function withAdminMediaConfigDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

export async function saveMediaStorageSettingsAction(
  input: MediaStorageSettingsInput,
): Promise<SaveMediaStorageResult> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminMediaConfigDatabase,
    {
      unauthorizedMessage: t.comments.adminRequired,
      errorLog: '[media:storage] Failed to save media storage settings:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const settings = await saveMediaStorageSettings(database, input)
        revalidatePath(routes.admin.home)
        revalidatePath(routes.admin.media)
        revalidatePath(routes.admin.settingsStorage)
        return { status: 'success' as const, settings }
      } catch (error) {
        return {
          status: 'error' as const,
          message: error instanceof Error ? error.message : t.common.tryAgain,
        }
      }
    },
  )
}

export async function testMediaStorageConnectionAction(
  input: MediaStorageSettingsInput,
): Promise<MediaStorageConnectionResult & { signInRequired?: boolean }> {
  const t = getMessages(await getRequestLocale())
  const result = await withAdmin(() =>
    withDatabase(database => testMediaStorageConnection(database, input)),
  )
  if (!result.authorized) {
    return { ok: false, message: t.comments.adminRequired, signInRequired: true }
  }
  return result.value
}
