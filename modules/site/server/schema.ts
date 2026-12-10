import { boolean, index, integer, jsonb, pgTable, serial, text, uniqueIndex } from 'drizzle-orm/pg-core'

export const siteSettings = pgTable('site_settings', {
  key: text('key').primaryKey(),
  schemaVersion: integer('schema_version').notNull(),
  value: jsonb('value').$type<Record<string, unknown>>().notNull(),
  updatedAt: text('updated_at').notNull(),
})

export const sitePreferences = pgTable('site_preferences', {
  key: text('key').primaryKey(),
  defaultLocale: text('default_locale').notNull().default('auto'),
  editorDiffGutter: boolean('editor_diff_gutter').notNull().default(true),
  accentMode: text('accent_mode', { enum: ['neutral', 'hue'] }).notNull().default('neutral'),
  accentHue: integer('accent_hue'),
  updatedAt: text('updated_at').notNull(),
})

export const siteEntries = pgTable('site_entries', {
  id: text('id').primaryKey(),
  kind: text('kind', { enum: ['project', 'experience'] }).notNull(),
  schemaVersion: integer('schema_version').notNull(),
  sortOrder: integer('sort_order').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull(),
  updatedAt: text('updated_at').notNull(),
}, table => [
  index('site_entries_kind_order_idx').on(table.kind, table.sortOrder, table.id),
])

export const siteHomeSections = pgTable('site_home_sections', {
  sectionKey: text('section_key').primaryKey(),
  title: text('title').notNull(),
  visible: boolean('visible').notNull(),
  sortOrder: integer('sort_order').notNull(),
  sourceMode: text('source_mode', { enum: ['latest', 'manual'] }).notNull(),
  maxItems: integer('max_items').notNull(),
  maxColumns: integer('max_columns'),
  updatedAt: text('updated_at').notNull(),
})

export const siteHomeItems = pgTable('site_home_items', {
  id: serial('id').primaryKey(),
  sectionKey: text('section_key')
    .notNull()
    .references(() => siteHomeSections.sectionKey, { onDelete: 'cascade' }),
  itemKind: text('item_kind', { enum: ['post', 'gallery', 'project', 'experience'] }).notNull(),
  itemId: text('item_id').notNull(),
  visible: boolean('visible').notNull(),
  sortOrder: integer('sort_order').notNull(),
}, table => [
  uniqueIndex('site_home_items_section_kind_item_unique').on(table.sectionKey, table.itemKind, table.itemId),
  index('site_home_items_section_order_idx').on(table.sectionKey, table.sortOrder, table.id),
])
