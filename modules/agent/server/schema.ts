import { index, integer, jsonb, pgTable, primaryKey, serial, text } from 'drizzle-orm/pg-core'
import { user } from '@/modules/auth/server/schema'
import { posts } from '@/modules/posts/server/schema'

export const agentConversations = pgTable('agent_conversations', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
  postId: text('post_id').references(() => posts.id, { onDelete: 'set null' }),
  model: text('model').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, table => [
  index('agent_conversations_updated_idx').on(table.updatedAt, table.id),
  index('agent_conversations_post_updated_idx').on(table.postId, table.updatedAt, table.id),
  index('agent_conversations_user_updated_idx').on(table.userId, table.updatedAt, table.id),
])

export const agentMessages = pgTable('agent_messages', {
  conversationId: text('conversation_id')
    .notNull()
    .references(() => agentConversations.id, { onDelete: 'cascade' }),
  id: text('id').notNull(),
  sortOrder: integer('sort_order').notNull(),
  role: text('role', { enum: ['user', 'assistant'] }).notNull(),
  parts: jsonb('parts').$type<Array<Record<string, unknown>>>().notNull(),
  createdAt: text('created_at').notNull(),
}, table => [
  primaryKey({ name: 'agent_messages_pk', columns: [table.conversationId, table.id] }),
  index('agent_messages_order_idx').on(table.conversationId, table.sortOrder),
])

export const agentRuns = pgTable('agent_runs', {
  id: serial('id').primaryKey(),
  runId: text('run_id').unique(),
  conversationId: text('conversation_id')
    .notNull()
    .references(() => agentConversations.id, { onDelete: 'cascade' }),
  userId: text('user_id').references(() => user.id, { onDelete: 'cascade' }),
  model: text('model').notNull(),
  stepCount: integer('step_count').notNull(),
  inputTokens: integer('input_tokens').notNull(),
  outputTokens: integer('output_tokens').notNull(),
  stoppedBy: text('stopped_by').notNull(),
  createdAt: text('created_at').notNull(),
}, table => [
  index('agent_runs_conversation_idx').on(table.conversationId, table.id),
  index('agent_runs_user_idx').on(table.userId, table.id),
])

export const agentGlobalUsageDaily = pgTable('agent_global_usage_daily', {
  usageDate: text('usage_date').primaryKey(),
  requestCount: integer('request_count').notNull().default(0),
  tokenCount: integer('token_count').notNull().default(0),
  updatedAt: text('updated_at').notNull(),
})

export const agentPublicIpUsageDaily = pgTable('agent_public_ip_usage_daily', {
  usageDate: text('usage_date').notNull(),
  clientIp: text('client_ip').notNull(),
  requestCount: integer('request_count').notNull().default(0),
  tokenCount: integer('token_count').notNull().default(0),
  lastSeenAt: text('last_seen_at').notNull(),
}, table => [
  primaryKey({ columns: [table.usageDate, table.clientIp], name: 'agent_public_ip_usage_daily_pk' }),
  index('agent_public_ip_usage_date_tokens_idx').on(table.usageDate, table.tokenCount),
])
