import 'server-only'
import { z } from 'zod'
import { AGENT_REASONING_LEVELS } from '../model'

export const PUBLIC_AGENT_MAX_BODY_BYTES = 128 * 1024
export const PUBLIC_AGENT_MAX_MESSAGES = 60
export const PUBLIC_AGENT_MAX_MESSAGE_CHARS = 8_000
export const PUBLIC_AGENT_MAX_TOTAL_CHARS = 24_000

export const ADMIN_AGENT_MAX_BODY_BYTES = 24 * 1024 * 1024
export const ADMIN_AGENT_MAX_MESSAGES = 120
export const ADMIN_AGENT_MAX_TOTAL_ATTACHMENTS = 16
export const ADMIN_AGENT_MAX_ATTACHMENT_URL_CHARS = 6 * 1024 * 1024

const PUBLIC_ALLOWED_TOOL_PART_TYPES = new Set([
  'tool-list_published_posts',
  'tool-read_published_post',
  'tool-list_published_gallery',
  'tool-get_site_config',
  'tool-search_site',
])

const FORBIDDEN_NESTED_PART_TYPES = new Set(['file', 'image', 'reasoning-file', 'steering-message'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function collectObjectStringsLength(value: unknown, depth = 0): number {
  if (depth > 8 || value == null) return 0
  if (typeof value === 'string') return value.length
  if (Array.isArray(value)) {
    let total = 0
    for (const item of value) total += collectObjectStringsLength(item, depth + 1)
    return total
  }
  if (isRecord(value)) {
    let total = 0
    for (const entry of Object.values(value)) total += collectObjectStringsLength(entry, depth + 1)
    return total
  }
  return 0
}

function containsForbiddenPublicPart(value: unknown, depth = 0): boolean {
  if (depth > 8 || value == null) return false
  if (Array.isArray(value)) {
    return value.some(item => containsForbiddenPublicPart(item, depth + 1))
  }
  if (!isRecord(value)) return false
  if (typeof value.type === 'string' && FORBIDDEN_NESTED_PART_TYPES.has(value.type)) {
    return true
  }
  return Object.values(value).some(entry => containsForbiddenPublicPart(entry, depth + 1))
}

function collectFileParts(
  value: unknown,
  found: Array<{ type: string; url?: unknown }>,
  depth = 0,
): void {
  if (depth > 8 || value == null) return
  if (Array.isArray(value)) {
    for (const item of value) collectFileParts(item, found, depth + 1)
    return
  }
  if (!isRecord(value)) return
  if (value.type === 'file' || value.type === 'reasoning-file' || value.type === 'image') {
    found.push({ type: value.type, url: value.url ?? value.image })
  }
  for (const entry of Object.values(value)) {
    collectFileParts(entry, found, depth + 1)
  }
}

export async function readBoundedJsonBody(
  request: Request,
  maxBytes: number,
): Promise<{ ok: true; value: unknown } | { ok: false; status: 400 | 413; error: string }> {
  const contentLengthHeader = request.headers.get('content-length')
  if (contentLengthHeader) {
    const parsedLength = Number.parseInt(contentLengthHeader, 10)
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      return { ok: false, status: 413, error: 'Request payload is too large.' }
    }
  }

  let rawText: string
  try {
    rawText = await request.text()
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' }
  }

  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    return { ok: false, status: 413, error: 'Request payload is too large.' }
  }

  try {
    return { ok: true, value: JSON.parse(rawText) as unknown }
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON request body.' }
  }
}

const publicChatBaseSchema = z.object({
  conversationId: z.string().uuid().optional(),
  postId: z.string().uuid().nullable().optional(),
  model: z.string().trim().min(1).max(160).optional(),
  reasoning: z.enum(AGENT_REASONING_LEVELS).optional(),
  messages: z.array(z.unknown()).min(1).max(PUBLIC_AGENT_MAX_MESSAGES),
})

export type ValidatedPublicChatPayload = z.infer<typeof publicChatBaseSchema>

export function validatePublicAgentRequest(
  body: unknown,
): { ok: true; data: ValidatedPublicChatPayload } | { ok: false; error: string } {
  const parsed = publicChatBaseSchema.safeParse(body)
  if (!parsed.success) {
    return {
      ok: false,
      error: `Messages array must contain between 1 and ${PUBLIC_AGENT_MAX_MESSAGES} messages.`,
    }
  }

  let totalChars = 0

  for (const rawMessage of parsed.data.messages) {
    if (!isRecord(rawMessage)) {
      return { ok: false, error: 'Each message must be a valid object.' }
    }
    const role = rawMessage.role
    if (role !== 'user' && role !== 'assistant') {
      return { ok: false, error: 'Only user and assistant messages are allowed in public chat.' }
    }
    const parts = rawMessage.parts
    if (!Array.isArray(parts) || parts.length === 0 || parts.length > 64) {
      return { ok: false, error: 'Each message must include valid parts.' }
    }

    if (containsForbiddenPublicPart(parts)) {
      return { ok: false, error: 'File attachments are not enabled in public chat.' }
    }

    let messageChars = 0
    for (const part of parts) {
      if (!isRecord(part) || typeof part.type !== 'string') {
        return { ok: false, error: 'Invalid message part structure.' }
      }
      if (role === 'user') {
        if (part.type !== 'text' || typeof part.text !== 'string') {
          return { ok: false, error: 'User messages in public chat may only contain text parts.' }
        }
        messageChars += part.text.length
        continue
      }

      // assistant 历史消息仅允许文本、推理、step-start 与公开只读工具部件，拒绝 dynamic-tool 注入
      if (
        part.type !== 'text' &&
        part.type !== 'reasoning' &&
        part.type !== 'step-start' &&
        !PUBLIC_ALLOWED_TOOL_PART_TYPES.has(part.type)
      ) {
        return { ok: false, error: 'Unsupported assistant message part in public chat.' }
      }
      messageChars += collectObjectStringsLength(part)
    }

    if (messageChars > PUBLIC_AGENT_MAX_MESSAGE_CHARS) {
      return {
        ok: false,
        error: `Message content exceeds the ${PUBLIC_AGENT_MAX_MESSAGE_CHARS} character limit.`,
      }
    }
    totalChars += messageChars
    if (totalChars > PUBLIC_AGENT_MAX_TOTAL_CHARS) {
      return {
        ok: false,
        error: `Conversation payload exceeds the ${PUBLIC_AGENT_MAX_TOTAL_CHARS} character limit.`,
      }
    }
  }

  return { ok: true, data: parsed.data }
}

export const adminLiveDraftSchema = z.object({
  id: z.string().min(1).max(120),
  title: z.string().max(300),
  date: z.string().max(32).nullable().optional(),
  body: z.string().max(80_000),
  versionId: z.string().uuid().nullable(),
})

export type AdminLiveDraftContext = z.infer<typeof adminLiveDraftSchema>

const adminChatBaseSchema = z.object({
  conversationId: z.string().uuid().optional(),
  postId: z.string().uuid().nullable().optional(),
  liveDraft: adminLiveDraftSchema.nullable().optional(),
  model: z.string().trim().min(1).max(160).optional(),
  reasoning: z.enum(AGENT_REASONING_LEVELS).optional(),
  messages: z.array(z.unknown()).min(1).max(ADMIN_AGENT_MAX_MESSAGES),
})

export type ValidatedAdminChatPayload = z.infer<typeof adminChatBaseSchema>

export function validateAdminAgentRequest(
  body: unknown,
): { ok: true; data: ValidatedAdminChatPayload } | { ok: false; error: string } {
  const parsed = adminChatBaseSchema.safeParse(body)
  if (!parsed.success) {
    return {
      ok: false,
      error: `Messages array must contain between 1 and ${ADMIN_AGENT_MAX_MESSAGES} messages.`,
    }
  }

  let attachmentCount = 0

  for (const rawMessage of parsed.data.messages) {
    if (!isRecord(rawMessage)) {
      return { ok: false, error: 'Each message must be a valid object.' }
    }
    if (rawMessage.role !== 'user' && rawMessage.role !== 'assistant') {
      return { ok: false, error: 'Only user and assistant messages are allowed.' }
    }
    if (!Array.isArray(rawMessage.parts) || rawMessage.parts.length === 0) {
      return { ok: false, error: 'Each message must include valid parts.' }
    }

    const fileParts: Array<{ type: string; url?: unknown }> = []
    collectFileParts(rawMessage.parts, fileParts)
    attachmentCount += fileParts.length
    if (attachmentCount > ADMIN_AGENT_MAX_TOTAL_ATTACHMENTS) {
      return {
        ok: false,
        error: `Too many file attachments (maximum ${ADMIN_AGENT_MAX_TOTAL_ATTACHMENTS}).`,
      }
    }

    for (const filePart of fileParts) {
      if (typeof filePart.url !== 'string' || !filePart.url.startsWith('data:')) {
        return {
          ok: false,
          error: 'Only inline data URL attachments are supported.',
        }
      }
      if (filePart.url.length > ADMIN_AGENT_MAX_ATTACHMENT_URL_CHARS) {
        return {
          ok: false,
          error: 'An attachment exceeds the maximum allowed size.',
        }
      }
    }
  }

  return { ok: true, data: parsed.data }
}
