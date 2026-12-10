import { pgTable, text } from 'drizzle-orm/pg-core'

export const systemBootstrapState = pgTable('system_bootstrap_state', {
  key: text('key').primaryKey(),
  coreSeededAt: text('core_seeded_at'),
  gallerySeededAt: text('gallery_seeded_at'),
  updatedAt: text('updated_at').notNull(),
})
