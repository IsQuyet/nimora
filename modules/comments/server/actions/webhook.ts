'use server'

import { z } from 'zod'
import { getMessages } from '@/lib/i18n'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateCommentWebhookMutation } from '@/lib/server/revalidate'
import { extractSafeErrorMessage, UserFacingError } from '@/lib/server/user-facing-error'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction, type AdminActionError } from '@/modules/auth/server/admin-action'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import {
  saveCommentWebhookSettings,
  testCommentWebhook,
  type CommentWebhookSettingsView,
} from '../credentials-webhook'

const saveWebhookSchema = z.object({
  enabled: z.boolean(),
  webhookUrl: z.string().trim().max(1000).optional(),
  clearWebhookUrl: z.boolean().optional(),
})

const testWebhookSchema = z.object({
  webhookUrl: z.string().trim().max(1000).optional(),
})

export type SaveCommentWebhookResult =
  | { status: 'success'; settings: CommentWebhookSettingsView }
  | AdminActionError

function withAdminWebhookDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

export async function saveCommentWebhookSettingsAction(
  input: unknown,
): Promise<SaveCommentWebhookResult> {
  const t = getMessages(await getRequestLocale())
  return runAdminAction(
    withAdminWebhookDatabase,
    {
      unauthorizedMessage: t.common.adminRequired,
      errorLog: '[comments:webhook] Failed to save comment webhook settings:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      try {
        const parsed = saveWebhookSchema.safeParse(input)
        if (!parsed.success) {
          throw new UserFacingError(parsed.error.issues[0]?.message ?? t.common.operationFailed)
        }
        const settings = await saveCommentWebhookSettings(database, parsed.data)
        revalidateCommentWebhookMutation()
        return { status: 'success' as const, settings }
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

export async function testCommentWebhookAction(
  input: unknown,
): Promise<{ ok: boolean; message: string; signInRequired?: boolean }> {
  const t = getMessages(await getRequestLocale())
  const authorized = await withAdminWebhookDatabase(database => {
    const parsed = testWebhookSchema.safeParse(input ?? {})
    if (!parsed.success) {
      return { ok: false, message: parsed.error.issues[0]?.message ?? t.common.operationFailed }
    }
    return testCommentWebhook(database, parsed.data)
  })
  if (!authorized.authorized) {
    return { ok: false, message: t.common.adminRequired, signInRequired: true }
  }
  return authorized.value
}
