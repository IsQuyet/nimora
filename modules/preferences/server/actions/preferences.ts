'use server'

import { getMessages } from '@/lib/i18n'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateSiteConfigMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage, UserFacingError } from '@/lib/server/user-facing-error'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction, type AdminActionError } from '@/modules/auth/server/admin-action'
import { sitePreferencesSchema, type SitePreferences } from '../../model'
import { getRequestLocale } from '../locale'
import { createSitePreferencesStore } from '../store'

export type SaveSitePreferencesResult =
  | { status: 'success'; preferences: SitePreferences }
  | AdminActionError

function withAdminPreferencesDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

export async function saveSitePreferencesAction(
  input: unknown,
): Promise<SaveSitePreferencesResult> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminPreferencesDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog: '[preferences] Failed to save site preferences:',
      errorMessage: t.siteSettings.saveErrorFeedback,
    },
    async database => {
      try {
        const parsed = sitePreferencesSchema.safeParse(input)
        if (!parsed.success) {
          throw new UserFacingError(parsed.error.issues[0]?.message ?? t.siteSettings.saveErrorFeedback)
        }
        const preferences = await createSitePreferencesStore(database).savePreferences(parsed.data)
        revalidateSiteConfigMutation()
        return { status: 'success' as const, preferences }
      } catch (error) {
        const safeMessage = extractSafeErrorMessage(error)
        if (safeMessage) {
          return { status: 'error' as const, message: safeMessage }
        }
        throw error
      }
    },
  )
}
