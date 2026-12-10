import { z } from 'zod'
import { SITE_LOCALE_PREFERENCES, type LocalePreference } from '@/lib/i18n/locales'
import { accentThemeSchema, type AccentTheme } from '@/lib/theme-accent'

export type SitePreferences = {
  defaultLocale: LocalePreference
  editorDiffGutter: boolean
  accent: AccentTheme
}

export const DEFAULT_SITE_PREFERENCES: SitePreferences = {
  defaultLocale: 'auto',
  editorDiffGutter: true,
  accent: { mode: 'neutral' },
}

export const sitePreferencesSchema = z.object({
  defaultLocale: z.enum(SITE_LOCALE_PREFERENCES).default('auto'),
  editorDiffGutter: z.boolean().default(true),
  accent: accentThemeSchema.default({ mode: 'neutral' }),
}).strict()
