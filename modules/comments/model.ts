import { z } from 'zod'
import type { UserControlStatus } from '@/modules/auth/model'

export const COMMENT_STATUSES = ['pending', 'published', 'hidden'] as const
export type CommentStatus = (typeof COMMENT_STATUSES)[number]

export const COMMENT_MAX_LENGTH = 2000
export const COMMENT_COOLDOWN_SECONDS = 30

export const commentBodySchema = z
  .string()
  .trim()
  .min(1, { error: '请输入评论内容。' })
  .max(COMMENT_MAX_LENGTH, { error: `评论内容最多 ${COMMENT_MAX_LENGTH} 个字符。` })

export const createCommentInputSchema = z
  .object({
    postId: z.string().uuid(),
    parentId: z.string().uuid().nullable().optional(),
    body: commentBodySchema,
  })
  .strict()

export const updateCommentInputSchema = z
  .object({
    id: z.string().uuid(),
    body: commentBodySchema,
  })
  .strict()

export const moderateCommentInputSchema = z
  .object({
    id: z.string().uuid(),
    status: z.enum(COMMENT_STATUSES),
  })
  .strict()

export type CommentAuthor = {
  id: string
  name: string
  image: string | null
  isAdmin: boolean
}

export type CommentEntry = {
  id: string
  postId: string
  parentId: string | null
  replyToAuthor?: { id: string; name: string } | null
  body: string
  status: CommentStatus
  createdAt: string
  updatedAt: string
  author: CommentAuthor
  isOwn: boolean
}

export type PublicCommentThread = CommentEntry & {
  replies: CommentEntry[]
}

export type AdminCommentItem = CommentEntry & {
  postTitle: string | null
  authorStatus: UserControlStatus
}

export type CommentWebhookSettingsView = {
  enabled: boolean
  hasWebhookUrl: boolean
  webhookUrlMask: string
  encryptionReady: boolean
  updatedAt: string | null
}

export type CommentWebhookSettingsInput = {
  enabled: boolean
  webhookUrl?: string
  clearWebhookUrl?: boolean
}
