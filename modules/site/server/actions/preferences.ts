'use server'

import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateSiteConfigMutation } from '@/lib/server/revalidate'
import { UserFacingError } from '@/lib/server/user-facing-error'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction, type AdminActionError } from '@/modules/auth/server/admin-action'
import { sitePreferencesSchema, type SitePreferences } from '../../site-model'
import { createSitePreferencesStore } from '../preferences-store'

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
      unauthorizedMessage: t.comments.adminRequired,
      errorLog: '[site:preferences] Failed to save preferences:',
      errorMessage: t.siteSettings.saveErrorFeedback,
    },
    async database => {
      const parsed = sitePreferencesSchema.safeParse(input)
      if (!parsed.success) {
        throw new UserFacingError(parsed.error.issues[0]?.message ?? t.siteSettings.saveErrorFeedback)
      }
      const preferences = await createSitePreferencesStore(database).savePreferences(parsed.data)
      revalidateSiteConfigMutation()
      return { status: 'success' as const, preferences }
    },
  )
}
