import { eq } from 'drizzle-orm'
import { normalizeLocalePreference } from '@/lib/i18n/locales'
import type { AppDatabase } from '@/lib/server/database'
import { UserFacingError } from '@/lib/server/user-facing-error'
import { normalizeAccentTheme } from '@/lib/theme-accent'
import {
  DEFAULT_SITE_PREFERENCES,
  sitePreferencesSchema,
  type SitePreferences,
} from '../model'
import { sitePreferences } from './schema'

export const SITE_PREFERENCES_KEY = 'default'

export type SitePreferencesStore = {
  getPreferences(): Promise<SitePreferences>
  savePreferences(input: SitePreferences): Promise<SitePreferences>
}

export function createSitePreferencesStore(database: AppDatabase): SitePreferencesStore {
  async function getPreferences(): Promise<SitePreferences> {
    const [row] = await database
      .select()
      .from(sitePreferences)
      .where(eq(sitePreferences.key, SITE_PREFERENCES_KEY))
      .limit(1)

    if (!row) return DEFAULT_SITE_PREFERENCES

    return {
      defaultLocale: normalizeLocalePreference(row.defaultLocale),
      editorDiffGutter: row.editorDiffGutter,
      diffDefaultView: row.diffDefaultView === 'source' ? 'source' : 'rendered',
      diffFoldUnchanged: row.diffFoldUnchanged,
      accent: normalizeAccentTheme(
        row.accentMode === 'hue' && typeof row.accentHue === 'number'
          ? { mode: 'hue', hue: row.accentHue }
          : { mode: 'neutral' },
      ),
    }
  }

  async function savePreferences(rawInput: SitePreferences): Promise<SitePreferences> {
    const parsedResult = sitePreferencesSchema.safeParse(rawInput)
    if (!parsedResult.success) {
      throw new UserFacingError(parsedResult.error.issues[0]?.message ?? '请检查站点偏好设置后再试。')
    }
    const parsed = parsedResult.data
    const accent = normalizeAccentTheme(parsed.accent)
    const now = new Date().toISOString()

    await database
      .insert(sitePreferences)
      .values({
        key: SITE_PREFERENCES_KEY,
        defaultLocale: parsed.defaultLocale,
        editorDiffGutter: parsed.editorDiffGutter,
        diffDefaultView: parsed.diffDefaultView,
        diffFoldUnchanged: parsed.diffFoldUnchanged,
        accentMode: accent.mode,
        accentHue: accent.mode === 'hue' ? accent.hue : null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: sitePreferences.key,
        set: {
          defaultLocale: parsed.defaultLocale,
          editorDiffGutter: parsed.editorDiffGutter,
          diffDefaultView: parsed.diffDefaultView,
          diffFoldUnchanged: parsed.diffFoldUnchanged,
          accentMode: accent.mode,
          accentHue: accent.mode === 'hue' ? accent.hue : null,
          updatedAt: now,
        },
      })

    return {
      defaultLocale: parsed.defaultLocale,
      editorDiffGutter: parsed.editorDiffGutter,
      diffDefaultView: parsed.diffDefaultView,
      diffFoldUnchanged: parsed.diffFoldUnchanged,
      accent,
    }
  }

  return { getPreferences, savePreferences }
}
