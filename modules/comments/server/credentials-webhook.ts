import 'server-only'
import { eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { validateOutboundEndpointUrl } from '@/lib/server/outbound-url'
import { getSiteUrl } from '@/lib/server/site-config'
import { routes } from '@/lib/routes'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  decryptStoredSecret,
  encryptStoredSecret,
  hasEncryptionSecret,
} from '@/modules/auth/server/secret-crypto'
import type { CommentWebhookSettingsInput, CommentWebhookSettingsView } from '../model'
import { commentNotificationSettings } from './schema'

const COMMENT_WEBHOOK_KEY = 'default'
const WEBHOOK_TIMEOUT_MS = 5_000

export const COMMENT_WEBHOOK_SECRET_CONTEXT = 'comments:webhook:v1'

export function buildCommentWebhookSecretAad(key: string): string {
  return `comments:webhook:${key}`
}

export type { CommentWebhookSettingsInput, CommentWebhookSettingsView }

export type PendingCommentNotificationPayload = {
  commentId: string
  postId: string
  authorName: string
  body: string
  createdAt: string
}

export function maskWebhookUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl)
    const tail = rawUrl.length > 6 ? rawUrl.slice(-4) : ''
    return `${parsed.origin}/•••${tail}`
  } catch {
    return '••••••'
  }
}

async function getRow(database: AppDatabase) {
  const [row] = await database
    .select()
    .from(commentNotificationSettings)
    .where(eq(commentNotificationSettings.key, COMMENT_WEBHOOK_KEY))
    .limit(1)
  return row ?? null
}

function buildView(
  row: typeof commentNotificationSettings.$inferSelect | null,
): CommentWebhookSettingsView {
  const hasWebhookUrl = Boolean(row?.encryptedWebhookUrl)
  return {
    enabled: Boolean(row?.enabled && hasWebhookUrl),
    hasWebhookUrl,
    webhookUrlMask: row?.webhookUrlMask ?? '',
    encryptionReady: hasEncryptionSecret(),
    updatedAt: row?.updatedAt ?? null,
  }
}

export async function getCommentWebhookSettingsView(
  database: AppDatabase,
): Promise<CommentWebhookSettingsView> {
  return buildView(await getRow(database))
}

export async function saveCommentWebhookSettings(
  database: AppDatabase,
  input: CommentWebhookSettingsInput,
  masterSecret?: string | null,
): Promise<CommentWebhookSettingsView> {
  const existing = await getRow(database)
  const trimmedUrl = input.webhookUrl?.trim() ?? ''

  let encryptedWebhookUrl = input.clearWebhookUrl ? '' : (existing?.encryptedWebhookUrl ?? '')
  let webhookUrlMask = input.clearWebhookUrl ? '' : (existing?.webhookUrlMask ?? '')

  if (trimmedUrl) {
    const validated = validateOutboundEndpointUrl(trimmedUrl)
    if (!validated.ok) {
      throw new UserFacingError(validated.message)
    }
    encryptedWebhookUrl = encryptStoredSecret(
      validated.url.toString(),
      COMMENT_WEBHOOK_SECRET_CONTEXT,
      masterSecret,
      { aad: buildCommentWebhookSecretAad(COMMENT_WEBHOOK_KEY) },
    )
    webhookUrlMask = maskWebhookUrl(validated.url.toString())
  }

  if (input.enabled && !encryptedWebhookUrl) {
    throw new UserFacingError('请先填写有效的 Webhook URL 再开启新评论通知。')
  }

  const now = new Date().toISOString()
  const [saved] = await database
    .insert(commentNotificationSettings)
    .values({
      key: COMMENT_WEBHOOK_KEY,
      enabled: input.enabled && Boolean(encryptedWebhookUrl),
      encryptedWebhookUrl,
      webhookUrlMask,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: commentNotificationSettings.key,
      set: {
        enabled: input.enabled && Boolean(encryptedWebhookUrl),
        encryptedWebhookUrl,
        webhookUrlMask,
        updatedAt: now,
      },
    })
    .returning()

  return buildView(saved)
}

async function resolveActiveWebhookUrl(
  database: AppDatabase,
  options: { overrideUrl?: string; ignoreEnabledFlag?: boolean; masterSecret?: string | null } = {},
): Promise<string | null> {
  const trimmedOverride = options.overrideUrl?.trim()
  if (trimmedOverride) {
    const validated = validateOutboundEndpointUrl(trimmedOverride)
    if (!validated.ok) throw new UserFacingError(validated.message)
    return validated.url.toString()
  }

  const row = await getRow(database)
  if (!row || !row.encryptedWebhookUrl) return null
  if (!options.ignoreEnabledFlag && !row.enabled) return null

  const decrypted = decryptStoredSecret(
    row.encryptedWebhookUrl,
    COMMENT_WEBHOOK_SECRET_CONTEXT,
    options.masterSecret,
    { aad: buildCommentWebhookSecretAad(row.key) },
  )
  const validated = validateOutboundEndpointUrl(decrypted)
  if (!validated.ok) return null
  return validated.url.toString()
}

function buildAdminCommentsUrl(): string {
  try {
    return new URL(routes.admin.comments, getSiteUrl()).toString()
  } catch {
    return routes.admin.comments
  }
}

async function sendWebhookJson(
  url: string,
  payload: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; status: number }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS)
  try {
    const response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      signal: controller.signal,
    })
    return { ok: response.ok, status: response.status }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * 新待审（pending）评论入库后的非阻塞异步 Webhook 推送。
 * 失败仅记录日志，绝不阻塞或回滚读者评论提交。
 */
export async function dispatchPendingCommentWebhook(
  database: AppDatabase,
  input: PendingCommentNotificationPayload,
  options: { fetchImpl?: typeof fetch; masterSecret?: string | null } = {},
): Promise<boolean> {
  const url = await resolveActiveWebhookUrl(database, { masterSecret: options.masterSecret })
  if (!url) return false

  const excerpt = input.body.length > 160 ? `${input.body.slice(0, 160)}…` : input.body
  const adminUrl = buildAdminCommentsUrl()
  const text = `[Nimora] 新待审评论（${input.authorName}）：${excerpt}\n审核地址：${adminUrl}`

  const result = await sendWebhookJson(
    url,
    {
      event: 'comment.pending',
      text,
      content: text,
      commentId: input.commentId,
      postId: input.postId,
      authorName: input.authorName,
      excerpt,
      adminUrl,
      createdAt: input.createdAt,
    },
    options.fetchImpl,
  )
  return result.ok
}

export async function testCommentWebhook(
  database: AppDatabase,
  input: { webhookUrl?: string },
  options: { fetchImpl?: typeof fetch; masterSecret?: string | null } = {},
): Promise<{ ok: boolean; message: string }> {
  try {
    const url = await resolveActiveWebhookUrl(database, {
      overrideUrl: input.webhookUrl,
      ignoreEnabledFlag: true,
      masterSecret: options.masterSecret,
    })
    if (!url) {
      return { ok: false, message: '请先输入或保存 Webhook URL。' }
    }
    const adminUrl = buildAdminCommentsUrl()
    const text = `[Nimora] 新评论 Webhook 连通测试成功。审核地址：${adminUrl}`
    const result = await sendWebhookJson(
      url,
      {
        event: 'comment.webhook_test',
        text,
        content: text,
        adminUrl,
        createdAt: new Date().toISOString(),
      },
      options.fetchImpl,
    )
    if (!result.ok) {
      return { ok: false, message: `Webhook 返回 HTTP ${result.status}。` }
    }
    return { ok: true, message: `Webhook 测试推送成功（HTTP ${result.status}）。` }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? error.message : 'Webhook 测试请求失败。',
    }
  }
}
