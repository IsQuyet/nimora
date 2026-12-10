import { boolean, integer, pgTable, text } from 'drizzle-orm/pg-core'

export const agentPublicPolicy = pgTable('agent_public_policy', {
  key: text('key').primaryKey(),
  publicChatEnabled: boolean('public_chat_enabled').notNull().default(false),
  dailyRequestLimit: integer('daily_request_limit').notNull(),
  dailyTokenLimit: integer('daily_token_limit').notNull(),
  maxStepsPerRun: integer('max_steps_per_run').notNull(),
  trippedAt: text('tripped_at'),
  trippedReason: text('tripped_reason'),
  updatedAt: text('updated_at').notNull(),
})

export const agentWritingMemory = pgTable('agent_writing_memory', {
  key: text('key').primaryKey(),
  content: text('content').notNull().default(''),
  updatedAt: text('updated_at').notNull(),
})
