'use client'

import { useState, type CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2Icon, SaveIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { useActionFeedback } from '@/hooks/useActionFeedback'
import { useBeforeUnload } from '@/hooks/useBeforeUnload'
import { LOCALE_META, SITE_LOCALE_PREFERENCES, SUPPORTED_LOCALES, useI18n, type LocalePreference } from '@/lib/i18n'
import { applyAccentToDocument, normalizeAccentTheme, readLocalAccentOverride } from '@/lib/theme-accent'
import type { SitePreferences } from '../model'
import { saveSitePreferencesAction } from '../server/actions/preferences'
import { AccentPaletteControls } from './accent-palette-controls'

export function PreferencesSettingsAdmin({ initial }: { initial: SitePreferences }) {
  const router = useRouter()
  const { t } = useI18n()
  const [preferences, setPreferences] = useState<SitePreferences>(initial)
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initial))
  const [saving, setSaving] = useState(false)
  const { notify: reportFeedback } = useActionFeedback()
  const isDirty = JSON.stringify(preferences) !== savedSnapshot

  useBeforeUnload(isDirty)

  async function handleSave() {
    if (saving) return
    setSaving(true)
    try {
      const result = await saveSitePreferencesAction(preferences)
      if (result.status === 'success') {
        setPreferences(result.preferences)
        setSavedSnapshot(JSON.stringify(result.preferences))
        reportFeedback({ status: 'success', message: t.siteSettings.preferencesSavedFeedback })
        if (readLocalAccentOverride() === null) {
          applyAccentToDocument(normalizeAccentTheme(result.preferences.accent))
        }
        router.refresh()
      } else {
        reportFeedback({
          status: 'error',
          message: result.message,
          signInRequired: result.signInRequired,
        })
      }
    } catch {
      reportFeedback({ status: 'error', message: t.siteSettings.saveErrorFeedback })
    } finally {
      setSaving(false)
    }
  }

  const previewAccent = normalizeAccentTheme(preferences.accent)
  const previewStyle =
    previewAccent.mode === 'hue'
      ? ({ '--accent-hue': String(previewAccent.hue) } as CSSProperties)
      : undefined

  return (
    <div className="space-y-8">
      <section className="space-y-6 rounded-2xl border p-5">
        <div className="space-y-1">
          <h2 className="font-medium">{t.siteSettings.preferencesHeading}</h2>
          <p className="text-sm text-muted-foreground">{t.siteSettings.preferencesDesc}</p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <Label htmlFor="pref-default-locale" className="font-medium">
              {t.siteSettings.defaultLocaleLabel}
            </Label>
            <p className="text-sm text-muted-foreground">{t.siteSettings.defaultLocaleHint}</p>
          </div>
          <Select
            value={preferences.defaultLocale}
            onValueChange={nextValue => {
              const value = nextValue as LocalePreference
              setPreferences(current => ({
                ...current,
                defaultLocale: SITE_LOCALE_PREFERENCES.includes(value) ? value : 'auto',
              }))
            }}
          >
            <SelectTrigger id="pref-default-locale" className="w-full shrink-0 sm:w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">{t.nav.localeAuto}</SelectItem>
              {SUPPORTED_LOCALES.map(option => (
                <SelectItem key={option} value={option}>
                  {LOCALE_META[option].nativeLabel}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-start justify-between gap-4 border-t pt-5">
          <div className="space-y-1">
            <Label htmlFor="pref-editor-diff-gutter" className="cursor-pointer font-medium">
              {t.siteSettings.editorDiffGutterLabel}
            </Label>
            <p className="text-sm text-muted-foreground">{t.siteSettings.editorDiffGutterHint}</p>
          </div>
          <Switch
            id="pref-editor-diff-gutter"
            checked={preferences.editorDiffGutter}
            onCheckedChange={checked =>
              setPreferences(current => ({ ...current, editorDiffGutter: checked }))
            }
            className="mt-0.5 shrink-0"
          />
        </div>

        <div className="flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <Label htmlFor="pref-diff-default-view" className="font-medium">
              {t.siteSettings.diffDefaultViewLabel}
            </Label>
            <p className="text-sm text-muted-foreground">{t.siteSettings.diffDefaultViewHint}</p>
          </div>
          <Select
            value={preferences.diffDefaultView}
            onValueChange={nextValue =>
              setPreferences(current => ({
                ...current,
                diffDefaultView: nextValue === 'source' ? 'source' : 'rendered',
              }))
            }
          >
            <SelectTrigger id="pref-diff-default-view" className="w-full shrink-0 sm:w-56">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="rendered">{t.siteSettings.diffDefaultViewRendered}</SelectItem>
              <SelectItem value="source">{t.siteSettings.diffDefaultViewSource}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-start justify-between gap-4 border-t pt-5">
          <div className="space-y-1">
            <Label htmlFor="pref-diff-fold-unchanged" className="cursor-pointer font-medium">
              {t.siteSettings.diffFoldUnchangedLabel}
            </Label>
            <p className="text-sm text-muted-foreground">{t.siteSettings.diffFoldUnchangedHint}</p>
          </div>
          <Switch
            id="pref-diff-fold-unchanged"
            checked={preferences.diffFoldUnchanged}
            onCheckedChange={checked =>
              setPreferences(current => ({ ...current, diffFoldUnchanged: checked }))
            }
            className="mt-0.5 shrink-0"
          />
        </div>

        <div className="space-y-3 border-t pt-5">
          <div className="space-y-1">
            <Label className="font-medium">{t.siteSettings.defaultAccentLabel}</Label>
            <p className="text-sm text-muted-foreground">{t.siteSettings.defaultAccentHint}</p>
          </div>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <AccentPaletteControls
              value={previewAccent}
              onChange={nextAccent =>
                setPreferences(current => ({ ...current, accent: nextAccent }))
              }
            />
            <div
              data-accent={previewAccent.mode}
              style={previewStyle}
              className="flex shrink-0 items-center gap-3 rounded-xl border bg-background px-3.5 py-2.5"
            >
              <span className="inline-flex h-7 items-center rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground">
                {t.siteSettings.defaultAccentPreviewBtn}
              </span>
              <span className="border-l-2 border-primary pl-2 text-xs font-medium text-foreground">
                {t.siteSettings.defaultAccentPreviewActive}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4">
          <p className="text-sm text-muted-foreground">
            {isDirty ? t.siteSettings.unsavedChangesHint : ''}
          </p>
          <Button type="button" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
            {saving ? t.siteSettings.savingBtn : t.siteSettings.savePreferencesBtn}
          </Button>
        </div>
      </section>
    </div>
  )
}
