import { boolean, index, pgTable, text, type AnyPgColumn } from 'drizzle-orm/pg-core'
import { user } from '@/modules/auth/server/schema'
import { posts } from '@/modules/posts/server/schema'
import { COMMENT_STATUSES, type CommentStatus } from '../model'

export const postComments = pgTable('post_comments', {
  id: text('id').primaryKey(),
  postId: text('post_id')
    .notNull()
    .references(() => posts.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  parentId: text('parent_id').references((): AnyPgColumn => postComments.id, { onDelete: 'cascade' }),
  replyToUserId: text('reply_to_user_id').references(() => user.id, { onDelete: 'set null' }),
  body: text('body').notNull(),
  status: text('status', { enum: COMMENT_STATUSES }).$type<CommentStatus>().notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, table => [
  index('post_comments_post_status_created_idx').on(table.postId, table.status, table.createdAt, table.id),
  index('post_comments_user_created_idx').on(table.userId, table.createdAt, table.id),
  index('post_comments_parent_idx').on(table.parentId, table.createdAt, table.id),
])

export const COMMENT_WEBHOOK_SECRET_CONTEXT = 'comments:webhook:v1'

export function buildCommentWebhookSecretAad(key: string): string {
  return `comments:webhook:${key}`
}

export const commentNotificationSettings = pgTable('comment_notification_settings', {
  key: text('key').primaryKey(),
  enabled: boolean('enabled').notNull().default(false),
  encryptedWebhookUrl: text('encrypted_webhook_url').notNull().default(''),
  webhookUrlMask: text('webhook_url_mask').notNull().default(''),
  updatedAt: text('updated_at').notNull(),
})
