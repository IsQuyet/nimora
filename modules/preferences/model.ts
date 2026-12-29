import { z } from 'zod'
import { SITE_LOCALE_PREFERENCES, type LocalePreference } from '@/lib/i18n/locales'
import { accentThemeSchema, type AccentTheme } from '@/lib/theme-accent'

export const DIFF_DEFAULT_VIEWS = ['rendered', 'source'] as const
export type DiffDefaultView = (typeof DIFF_DEFAULT_VIEWS)[number]

export type SitePreferences = {
  defaultLocale: LocalePreference
  editorDiffGutter: boolean
  diffDefaultView: DiffDefaultView
  diffFoldUnchanged: boolean
  accent: AccentTheme
}

export const DEFAULT_SITE_PREFERENCES: SitePreferences = {
  defaultLocale: 'auto',
  editorDiffGutter: true,
  diffDefaultView: 'rendered',
  diffFoldUnchanged: true,
  accent: { mode: 'neutral' },
}

export const sitePreferencesSchema = z
  .object({
    defaultLocale: z.enum(SITE_LOCALE_PREFERENCES).default('auto'),
    editorDiffGutter: z.boolean().default(true),
    diffDefaultView: z.enum(DIFF_DEFAULT_VIEWS).default('rendered'),
    diffFoldUnchanged: z.boolean().default(true),
    accent: accentThemeSchema.default({ mode: 'neutral' }),
  })
  .strict()
