'use server'

import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateStorageSettingsMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage } from '@/lib/server/user-facing-error'
import { runAdminAction } from '@/modules/auth/server/admin-action'
import { withAdmin } from '@/modules/auth/server/admin'
import type { MediaStorageSettingsInput, MediaStorageSettingsView } from '../../model'
import {
  saveMediaStorageSettings,
  testMediaStorageConnection,
  type MediaStorageConnectionResult,
} from '../credentials-storage'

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
      unauthorizedMessage: t.common.adminRequired,
      errorLog: '[media:storage] Failed to save media storage settings:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const settings = await saveMediaStorageSettings(database, input)
        revalidateStorageSettingsMutation()
        return { status: 'success' as const, settings }
      } catch (error) {
        const safeMessage = extractSafeErrorMessage(error)
        if (safeMessage) {
          return {
            status: 'error' as const,
            message: safeMessage,
          }
        }
        throw error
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
    return { ok: false, message: t.common.adminRequired, signInRequired: true }
  }
  return result.value
}
