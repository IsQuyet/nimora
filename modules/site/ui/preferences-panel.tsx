'use client'

import { useEffect, useId, useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { MonitorIcon, MoonIcon, SunIcon } from 'lucide-react'
import { useTheme } from 'next-themes'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Separator } from '@/components/ui/separator'
import { LOCALE_META, SUPPORTED_LOCALES, useI18n, type LocalePreference } from '@/lib/i18n'
import { setLocalePreferenceAction } from '@/lib/i18n/actions'
import {
  DEFAULT_REDUCED_MOTION,
  REDUCED_MOTION_CHANGE_EVENT,
  REDUCED_MOTION_STORAGE_KEY,
  readLocalReducedMotion,
  saveLocalReducedMotion,
  type ReducedMotionPreference,
} from '@/lib/motion-preference'
import {
  ACCENT_CHANGE_EVENT,
  ACCENT_STORAGE_KEY,
  DEFAULT_PROJECT_ACCENT,
  applyAccentToDocument,
  isSameAccentTheme,
  normalizeAccentTheme,
  readLocalAccentOverride,
  saveLocalAccentOverride,
  type AccentTheme,
} from '@/lib/theme-accent'
import { cn } from '@/lib/utils'
import { AccentPaletteControls } from './accent-palette-controls'

function sameOptionalAccent(a: AccentTheme | null, b: AccentTheme | null): boolean {
  return a === b || (a !== null && b !== null && isSameAccentTheme(a, b))
}

/** 订阅站点默认与本地覆盖的强调色状态，确保桌面弹层触发点与偏好面板实时一致。 */
export function useAccentPreference(defaultAccent: AccentTheme = DEFAULT_PROJECT_ACCENT) {
  const normalizedDefault = normalizeAccentTheme(defaultAccent)
  const defaultMode = normalizedDefault.mode
  const defaultHue = normalizedDefault.mode === 'hue' ? normalizedDefault.hue : -1
  const siteDefault = useMemo<AccentTheme>(
    () => (defaultMode === 'hue' ? { mode: 'hue', hue: defaultHue } : { mode: 'neutral' }),
    [defaultHue, defaultMode],
  )
  const [localOverride, setLocalOverride] = useState<AccentTheme | null>(null)

  useEffect(() => {
    const syncFromStorage = () => {
      const stored = readLocalAccentOverride()
      setLocalOverride(prev => (sameOptionalAccent(prev, stored) ? prev : stored))
      applyAccentToDocument(stored ?? siteDefault)
    }

    syncFromStorage()

    const onCustomChange = () => {
      const stored = readLocalAccentOverride()
      setLocalOverride(prev => (sameOptionalAccent(prev, stored) ? prev : stored))
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === ACCENT_STORAGE_KEY) {
        syncFromStorage()
      }
    }

    window.addEventListener(ACCENT_CHANGE_EVENT, onCustomChange)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(ACCENT_CHANGE_EVENT, onCustomChange)
      window.removeEventListener('storage', onStorage)
    }
  }, [siteDefault])

  const effectiveAccent = localOverride ?? siteDefault

  function setAccent(next: AccentTheme) {
    const nextOverride = isSameAccentTheme(next, siteDefault) ? null : next
    setLocalOverride(nextOverride)
    saveLocalAccentOverride(nextOverride, siteDefault)
  }

  function resetAccent() {
    setLocalOverride(null)
    saveLocalAccentOverride(null, siteDefault)
  }

  return {
    siteDefault,
    localOverride,
    effectiveAccent,
    setAccent,
    resetAccent,
  }
}

/**
 * 桌面端 ⚙️ 浮层与移动端抽屉底部共用的 4 项访客通用本地偏好控件：
 * 1. 可扩展语言下拉选择器（动态遍历注册语言，展示原生语言名 Autonym）
 * 2. 明暗主题三态切换（独立于强调色）
 * 3. OKLCH 强调色调色板（单行色相滑块 + 纯中性圆形钮）
 * 4. 减弱动效三态切换（跟随系统 / 开启 / 关闭，同步 MotionConfig 与 CSS）
 */
export function PreferencesPanel({
  defaultAccent = DEFAULT_PROJECT_ACCENT,
}: {
  defaultAccent?: AccentTheme
}) {
  const router = useRouter()
  const { preference: localePreference, t } = useI18n()
  const { theme, setTheme } = useTheme()
  const [localePending, startLocaleTransition] = useTransition()
  const localeSelectId = useId()
  const { localOverride, effectiveAccent, setAccent, resetAccent } = useAccentPreference(defaultAccent)
  const [reducedMotion, setReducedMotion] = useState<ReducedMotionPreference>(DEFAULT_REDUCED_MOTION)

  useEffect(() => {
    const syncMotion = () => {
      const stored = readLocalReducedMotion()
      setReducedMotion(prev => (prev === stored ? prev : stored))
    }
    syncMotion()

    const onCustomChange = () => syncMotion()
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === REDUCED_MOTION_STORAGE_KEY) {
        syncMotion()
      }
    }

    window.addEventListener(REDUCED_MOTION_CHANGE_EVENT, onCustomChange)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(REDUCED_MOTION_CHANGE_EVENT, onCustomChange)
      window.removeEventListener('storage', onStorage)
    }
  }, [])

  function handleLocaleChange(nextValue: string) {
    const nextPreference = nextValue as LocalePreference
    startLocaleTransition(async () => {
      await setLocalePreferenceAction(nextPreference)
      router.refresh()
    })
  }

  function handleReducedMotionChange(next: ReducedMotionPreference) {
    setReducedMotion(next)
    saveLocalReducedMotion(next)
  }

  const themes = [
    { id: 'light', label: t.nav.themeLight, icon: SunIcon },
    { id: 'dark', label: t.nav.themeDark, icon: MoonIcon },
    { id: 'system', label: t.nav.themeSystem, icon: MonitorIcon },
  ] as const

  const motionOptions: ReadonlyArray<{ id: ReducedMotionPreference; label: string }> = [
    { id: 'system', label: t.nav.motionSystem },
    { id: 'reduce', label: t.nav.motionReduce },
    { id: 'normal', label: t.nav.motionNormal },
  ]

  return (
    <div className="space-y-3">
      {/* 1. 可扩展语言下拉选择器（恒定单行布局，支持 N 种语言滚动扩展） */}
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={localeSelectId} className="min-w-0 truncate text-xs font-medium text-muted-foreground">
          {t.nav.language}
        </label>
        <Select
          value={localePreference}
          onValueChange={handleLocaleChange}
          disabled={localePending}
        >
          <SelectTrigger
            id={localeSelectId}
            size="sm"
            aria-label={t.nav.language}
            aria-busy={localePending}
            className="h-8 w-36 shrink-0 text-xs"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" align="end" className="max-h-60">
            <SelectItem value="auto">{t.nav.localeAuto}</SelectItem>
            {SUPPORTED_LOCALES.map(code => (
              <SelectItem key={code} value={code}>
                {LOCALE_META[code].nativeLabel}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Separator />

      {/* 2. 独立明暗主题三态切换 */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-muted-foreground">{t.nav.theme}</span>
        <div
          role="radiogroup"
          aria-label={t.nav.theme}
          className="grid grid-cols-3 gap-1 rounded-lg bg-muted/60 p-1"
        >
          {themes.map(({ id, label, icon: Icon }) => {
            const active = (theme ?? 'system') === id
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTheme(id)}
                className={cn(
                  'inline-flex cursor-pointer flex-col items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  active
                    ? 'bg-background font-medium text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-3.5" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </div>
      </div>

      <Separator />

      {/* 3. OKLCH 强调色调色板（与明暗主题分栏隔开） */}
      <AccentPaletteControls
        compact
        value={effectiveAccent}
        onChange={setAccent}
        hasOverride={localOverride !== null}
        onReset={resetAccent}
      />

      <Separator />

      {/* 4. 减弱动效本地偏好 */}
      <div className="space-y-2">
        <span className="block text-xs font-medium text-muted-foreground">{t.nav.reducedMotion}</span>
        <div
          role="radiogroup"
          aria-label={t.nav.reducedMotion}
          className="grid grid-cols-3 gap-1 rounded-lg bg-muted/60 p-1"
        >
          {motionOptions.map(({ id, label }) => {
            const active = reducedMotion === id
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleReducedMotionChange(id)}
                className={cn(
                  'inline-flex cursor-pointer items-center justify-center rounded-md px-2 py-1.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  active
                    ? 'bg-background font-medium text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}
