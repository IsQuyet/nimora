import { boolean, index, integer, jsonb, pgTable, primaryKey, serial, text, uniqueIndex } from 'drizzle-orm/pg-core'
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
  sortOrder: integer('sort_order').notNull(),
  createdAt: text('created_at').notNull(),
}, table => [
  uniqueIndex('agent_models_provider_model_unique').on(table.providerId, table.modelId),
  index('agent_models_provider_order_idx').on(table.providerId, table.sortOrder, table.id),
])

export const agentConversations = pgTable('agent_conversations', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  postId: text('post_id').references(() => posts.id, { onDelete: 'set null' }),
  model: text('model').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, table => [
  index('agent_conversations_updated_idx').on(table.updatedAt, table.id),
  index('agent_conversations_post_updated_idx').on(table.postId, table.updatedAt, table.id),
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
  conversationId: text('conversation_id')
    .notNull()
    .references(() => agentConversations.id, { onDelete: 'cascade' }),
  model: text('model').notNull(),
  stepCount: integer('step_count').notNull(),
  inputTokens: integer('input_tokens').notNull(),
  outputTokens: integer('output_tokens').notNull(),
  stoppedBy: text('stopped_by').notNull(),
  createdAt: text('created_at').notNull(),
}, table => [
  index('agent_runs_conversation_idx').on(table.conversationId, table.id),
])
