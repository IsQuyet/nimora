'use client'

import { useEffect, useId, useMemo, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import {
  LanguagesIcon,
  MonitorIcon,
  MoonIcon,
  PaletteIcon,
  RotateCcwIcon,
  SparklesIcon,
  SunIcon,
  SunMoonIcon,
  ZapIcon,
  ZapOffIcon,
  type LucideIcon,
} from 'lucide-react'
import { useTheme } from 'next-themes'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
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

/** 订阅站点默认与本地覆盖的强调色状态，确保跨标签与双端偏好面板实时一致。 */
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

function ResetButton({
  visible,
  label,
  onClick,
  disabled = false,
}: {
  visible: boolean
  label: string
  onClick: () => void
  disabled?: boolean
}) {
  if (!visible) return null
  return (
    <button
      type="button"
      disabled={disabled}
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50"
    >
      <RotateCcwIcon className="size-3.5" aria-hidden="true" />
    </button>
  )
}

function PreferenceSection({
  icon: Icon,
  label,
  meta,
  resetAction,
  children,
}: {
  icon: LucideIcon
  label: string
  meta?: string
  resetAction?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="space-y-2">
      <div className="flex h-6 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span className="truncate text-[13px] font-medium text-foreground">{label}</span>
          {meta && (
            <span className="shrink-0 font-mono text-xs tabular-nums text-muted-foreground">
              {meta}
            </span>
          )}
        </div>
        {resetAction}
      </div>
      {children}
    </div>
  )
}

/**
 * 桌面端 ⚙️ 浮层与移动端抽屉底部共用的 4 项访客通用本地偏好控件：
 * 统一采用「图标 + 标题 + 统一重置钮」行首结构与等高 `h-9` 圆角控件面：
 * 1. 可扩展语言下拉选择器（动态遍历注册语言，展示原生语言名 Autonym）
 * 2. 明暗主题三态切换（独立于强调色）
 * 3. OKLCH 强调色调色板（同高滑轨容器 + 单行色相滑块 + 纯中性圆形钮）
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

  const currentTheme = theme ?? 'system'
  const themes = [
    { id: 'light', label: t.nav.themeLight, icon: SunIcon },
    { id: 'dark', label: t.nav.themeDark, icon: MoonIcon },
    { id: 'system', label: t.nav.themeSystem, icon: MonitorIcon },
  ] as const

  const motionOptions: ReadonlyArray<{
    id: ReducedMotionPreference
    label: string
    icon: LucideIcon
  }> = [
    { id: 'system', label: t.nav.motionSystem, icon: MonitorIcon },
    { id: 'reduce', label: t.nav.motionReduce, icon: ZapOffIcon },
    { id: 'normal', label: t.nav.motionNormal, icon: ZapIcon },
  ]

  const accentMeta =
    effectiveAccent.mode === 'neutral' ? t.nav.accentNeutral : `${effectiveAccent.hue}°`

  return (
    <div className="space-y-4">
      {/* 1. 可扩展语言下拉选择器（恒定单行布局，支持 N 种语言滚动扩展） */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <LanguagesIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <label
            htmlFor={localeSelectId}
            className="min-w-0 truncate text-[13px] font-medium text-foreground"
          >
            {t.nav.language}
          </label>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <ResetButton
            visible={localePreference !== 'auto'}
            disabled={localePending}
            label={`${t.nav.resetToDefault}: ${t.nav.language}`}
            onClick={() => handleLocaleChange('auto')}
          />
          <Select
            value={localePreference}
            onValueChange={handleLocaleChange}
            disabled={localePending}
          >
            <SelectTrigger
              id={localeSelectId}
              aria-label={t.nav.language}
              aria-busy={localePending}
              className="h-9 w-36 shrink-0 rounded-lg text-[13px]"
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
      </div>

      {/* 2. 独立明暗主题三态切换 */}
      <PreferenceSection
        icon={SunMoonIcon}
        label={t.nav.theme}
        resetAction={
          <ResetButton
            visible={currentTheme !== 'system'}
            label={`${t.nav.resetToDefault}: ${t.nav.theme}`}
            onClick={() => setTheme('system')}
          />
        }
      >
        <div
          role="radiogroup"
          aria-label={t.nav.theme}
          className="grid h-9 grid-cols-3 gap-1 rounded-lg bg-muted/60 p-1"
        >
          {themes.map(({ id, label, icon: Icon }) => {
            const active = currentTheme === id
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTheme(id)}
                className={cn(
                  'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  active
                    ? 'bg-background font-medium text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </div>
      </PreferenceSection>

      {/* 3. OKLCH 强调色调色板（与明暗主题分栏隔开，等高圆角容器统一节奏） */}
      <PreferenceSection
        icon={PaletteIcon}
        label={t.nav.accentColor}
        meta={accentMeta}
        resetAction={
          <ResetButton
            visible={localOverride !== null}
            label={t.nav.accentResetSiteDefault}
            onClick={resetAccent}
          />
        }
      >
        <AccentPaletteControls
          compact
          hideHeader
          value={effectiveAccent}
          onChange={setAccent}
          hasOverride={localOverride !== null}
          onReset={resetAccent}
        />
      </PreferenceSection>

      {/* 4. 减弱动效本地偏好 */}
      <PreferenceSection
        icon={SparklesIcon}
        label={t.nav.reducedMotion}
        resetAction={
          <ResetButton
            visible={reducedMotion !== 'system'}
            label={`${t.nav.resetToDefault}: ${t.nav.reducedMotion}`}
            onClick={() => handleReducedMotionChange('system')}
          />
        }
      >
        <div
          role="radiogroup"
          aria-label={t.nav.reducedMotion}
          className="grid h-9 grid-cols-3 gap-1 rounded-lg bg-muted/60 p-1"
        >
          {motionOptions.map(({ id, label, icon: Icon }) => {
            const active = reducedMotion === id
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleReducedMotionChange(id)}
                className={cn(
                  'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                  active
                    ? 'bg-background font-medium text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </div>
      </PreferenceSection>
    </div>
  )
}
