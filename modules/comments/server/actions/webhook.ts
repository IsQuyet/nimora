'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { withAdmin } from '@/modules/auth/server/admin'
import {
  saveCommentWebhookSettings,
  testCommentWebhook,
  type CommentWebhookSettingsView,
} from '../webhook'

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
  | { status: 'error'; message: string; signInRequired?: boolean }

export async function saveCommentWebhookSettingsAction(
  input: unknown,
): Promise<SaveCommentWebhookResult> {
  const t = getMessages(await getRequestLocale())
  const authorized = await withAdmin(() => {
    const parsed = saveWebhookSchema.safeParse(input)
    if (!parsed.success) {
      return { status: 'error' as const, message: parsed.error.issues[0]?.message ?? t.common.tryAgain }
    }
    return withDatabase(async database => {
      try {
        const settings = await saveCommentWebhookSettings(database, parsed.data)
        revalidatePath(routes.admin.settingsSite)
        revalidatePath(routes.admin.comments)
        return { status: 'success' as const, settings }
      } catch (error) {
        return {
          status: 'error' as const,
          message: error instanceof Error ? error.message : t.common.tryAgain,
        }
      }
    })
  })

  if (!authorized.authorized) {
    return { status: 'error', message: t.comments.adminRequired, signInRequired: true }
  }
  return authorized.value
}

export async function testCommentWebhookAction(
  input: unknown,
): Promise<{ ok: boolean; message: string; signInRequired?: boolean }> {
  const t = getMessages(await getRequestLocale())
  const authorized = await withAdmin(() => {
    const parsed = testWebhookSchema.safeParse(input ?? {})
    if (!parsed.success) {
      return { ok: false, message: parsed.error.issues[0]?.message ?? t.common.tryAgain }
    }
    return withDatabase(database => testCommentWebhook(database, parsed.data))
  })
  if (!authorized.authorized) {
    return { ok: false, message: t.comments.adminRequired, signInRequired: true }
  }
  return authorized.value
}
