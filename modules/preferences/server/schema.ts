import { boolean, integer, pgTable, text } from 'drizzle-orm/pg-core'

export const sitePreferences = pgTable('site_preferences', {
  key: text('key').primaryKey(),
  defaultLocale: text('default_locale').notNull().default('auto'),
  editorDiffGutter: boolean('editor_diff_gutter').notNull().default(true),
  accentMode: text('accent_mode', { enum: ['neutral', 'hue'] }).notNull().default('neutral'),
  accentHue: integer('accent_hue'),
  updatedAt: text('updated_at').notNull(),
})
