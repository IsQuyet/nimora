'use server'

import { getMessages } from '@/lib/i18n'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateUserControlMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage } from '@/lib/server/user-facing-error'
import { userControlInputSchema, type ManagedUserSummary } from '@/modules/auth/model'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction, type AdminActionError } from '@/modules/auth/server/admin-action'
import { createUserControlStore } from '@/modules/auth/server/users'
import { getRequestLocale } from '@/modules/preferences/server/locale'

function withAdminAccessDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

export type SetUserControlStatusResult =
  | { status: 'success'; user: ManagedUserSummary }
  | AdminActionError

export async function setUserControlStatusAction(
  input: unknown,
): Promise<SetUserControlStatusResult> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminAccessDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog: '[access:users] Failed to update user status:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const parsed = userControlInputSchema.safeParse(input)
        if (!parsed.success) {
          return { status: 'error' as const, message: t.common.operationFailed }
        }
        const result = await createUserControlStore(database).setUserStatus(parsed.data.userId, {
          status: parsed.data.status,
          note: parsed.data.note,
        })
        if (result.status === 'missing') {
          return { status: 'error' as const, message: t.accessControl.userNotFound }
        }
        if (result.status === 'forbidden') {
          return { status: 'error' as const, message: t.accessControl.adminCannotBeBlocked }
        }
        if (result.status !== 'success') {
          return { status: 'error' as const, message: t.common.operationFailed }
        }
        revalidateUserControlMutation()
        return { status: 'success' as const, user: result.user }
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
