import { boolean, index, integer, jsonb, pgTable, primaryKey, serial, text, uniqueIndex } from 'drizzle-orm/pg-core'
import { user } from '@/modules/auth/server/schema'
import { posts } from '@/modules/posts/server/schema'
import { AGENT_PROTOCOLS, type AgentProtocol } from '../model'

export const agentProviders = pgTable('agent_providers', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  protocol: text('protocol', { enum: AGENT_PROTOCOLS }).$type<AgentProtocol>().notNull(),
  baseUrl: text('base_url'),
  encryptedApiKey: text('encrypted_api_key').notNull(),
  apiKeyMask: text('api_key_mask').notNull(),
  enabled: boolean('enabled').notNull(),
  statelessStore: boolean('stateless_store').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, table => [
  index('agent_providers_updated_idx').on(table.updatedAt, table.id),
])

export const agentModels = pgTable('agent_models', {
  id: text('id').primaryKey(),
  providerId: text('provider_id')
    .notNull()
    .references(() => agentProviders.id, { onDelete: 'cascade' }),
  modelId: text('model_id').notNull(),
  label: text('label').notNull(),
  isReasoning: boolean('is_reasoning').notNull(),
  isDefault: boolean('is_default').notNull(),
  enabled: boolean('enabled').notNull(),
  publicEnabled: boolean('public_enabled').notNull().default(false),
  sortOrder: integer('sort_order').notNull(),
  createdAt: text('created_at').notNull(),
}, table => [
  uniqueIndex('agent_models_provider_model_unique').on(table.providerId, table.modelId),
  index('agent_models_provider_order_idx').on(table.providerId, table.sortOrder, table.id),
])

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

export const agentQuotaSettings = pgTable('agent_quota_settings', {
  key: text('key').primaryKey(),
  publicChatEnabled: boolean('public_chat_enabled').notNull().default(false),
  dailyRequestLimit: integer('daily_request_limit').notNull(),
  dailyTokenLimit: integer('daily_token_limit').notNull(),
  maxStepsPerRun: integer('max_steps_per_run').notNull(),
  cooldownSeconds: integer('cooldown_seconds').notNull(),
  trippedAt: text('tripped_at'),
  trippedReason: text('tripped_reason'),
  writingMemory: text('writing_memory').notNull().default(''),
  updatedAt: text('updated_at').notNull(),
})

export const agentUsageDaily = pgTable('agent_usage_daily', {
  userId: text('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  usageDate: text('usage_date').notNull(),
  requestCount: integer('request_count').notNull().default(0),
  tokenCount: integer('token_count').notNull().default(0),
  inFlightUntil: text('in_flight_until'),
  lastRequestAt: text('last_request_at'),
  updatedAt: text('updated_at').notNull(),
}, table => [
  primaryKey({ columns: [table.userId, table.usageDate], name: 'agent_usage_daily_pk' }),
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

export const agentBlockedIps = pgTable('agent_blocked_ips', {
  ip: text('ip').primaryKey(),
  reason: text('reason').notNull().default(''),
  createdAt: text('created_at').notNull(),
})
