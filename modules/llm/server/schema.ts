import { sql } from 'drizzle-orm'
import { boolean, index, integer, pgTable, text, uniqueIndex } from 'drizzle-orm/pg-core'
import { LLM_PROTOCOLS, type LlmProtocol } from '../model'

export const LLM_PROVIDER_SECRET_CONTEXT = 'llm:provider:v1'

export function buildLlmProviderSecretAad(providerId: string): string {
  return `provider:${providerId}`
}

export const llmProviders = pgTable('llm_providers', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  protocol: text('protocol', { enum: LLM_PROTOCOLS }).$type<LlmProtocol>().notNull(),
  baseUrl: text('base_url'),
  encryptedApiKey: text('encrypted_api_key').notNull(),
  apiKeyMask: text('api_key_mask').notNull(),
  enabled: boolean('enabled').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
}, table => [
  index('llm_providers_updated_idx').on(table.updatedAt, table.id),
])

export const llmModels = pgTable('llm_models', {
  id: text('id').primaryKey(),
  providerId: text('provider_id')
    .notNull()
    .references(() => llmProviders.id, { onDelete: 'cascade' }),
  modelId: text('model_id').notNull(),
  label: text('label').notNull(),
  isReasoning: boolean('is_reasoning').notNull(),
  isDefault: boolean('is_default').notNull(),
  enabled: boolean('enabled').notNull(),
  publicEnabled: boolean('public_enabled').notNull().default(false),
  sortOrder: integer('sort_order').notNull(),
  createdAt: text('created_at').notNull(),
}, table => [
  uniqueIndex('llm_models_provider_model_unique').on(table.providerId, table.modelId),
  uniqueIndex('llm_models_single_default_unique')
    .on(table.isDefault)
    .where(sql`${table.isDefault} = true`),
  index('llm_models_provider_order_idx').on(table.providerId, table.sortOrder, table.id),
])
