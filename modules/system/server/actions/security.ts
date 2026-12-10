'use server'

import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateSystemSecurityMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage } from '@/lib/server/user-facing-error'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction, type AdminActionError } from '@/modules/auth/server/admin-action'
import { rotateLocalAuthSecret } from '../security'

export type RotateLocalAuthSecretResult =
  | { status: 'success'; reencrypted: number; message: string }
  | AdminActionError

function withAdminSystemDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

export async function rotateLocalAuthSecretAction(): Promise<RotateLocalAuthSecretResult> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminSystemDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog: '[system:security] Failed to rotate local AUTH_SECRET:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const result = await rotateLocalAuthSecret(database)
        revalidateSystemSecurityMutation()
        return {
          status: 'success' as const,
          reencrypted: result.reencrypted,
          message: t.systemSecurity.rotateSuccessFeedback(result.reencrypted),
        }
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
