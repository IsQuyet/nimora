'use client'

import { useEffect, useId, useMemo, useState, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import {
  BlendIcon,
  CheckIcon,
  DropletIcon,
  GlobeIcon,
  MonitorIcon,
  MoonIcon,
  PaletteIcon,
  RotateCcwIcon,
  SunIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react'
import { useTheme } from 'next-themes'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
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
  DEFAULT_BRAND_HUE,
  DEFAULT_PROJECT_ACCENT,
  applyAccentToDocument,
  isSameAccentTheme,
  normalizeAccentHue,
  normalizeAccentTheme,
  readLocalAccentOverride,
  saveLocalAccentOverride,
  type AccentTheme,
} from '@/lib/theme-accent'
import { AccentHueBand } from './accent-palette-controls'

function sameStoredAccent(a: AccentTheme | null, b: AccentTheme | null): boolean {
  if (a === b) return true
  if (a === null || b === null) return false
  return a.mode === b.mode && a.hue === b.hue
}

/** 订阅站点默认与本地覆盖的强调色状态，确保跨标签与偏好面板实时一致。 */
export function useAccentPreference(defaultAccent: AccentTheme = DEFAULT_PROJECT_ACCENT) {
  const normalizedDefault = normalizeAccentTheme(defaultAccent)
  const defaultMode = normalizedDefault.mode
  const defaultHue = normalizedDefault.hue
  const siteDefault = useMemo<AccentTheme>(
    () =>
      defaultMode === 'hue'
        ? { mode: 'hue', hue: defaultHue ?? DEFAULT_BRAND_HUE }
        : defaultHue === undefined
          ? { mode: 'neutral' }
          : { mode: 'neutral', hue: defaultHue },
    [defaultHue, defaultMode],
  )
  const [localOverride, setLocalOverride] = useState<AccentTheme | null>(null)

  useEffect(() => {
    const syncFromStorage = () => {
      const stored = readLocalAccentOverride()
      setLocalOverride(prev => (sameStoredAccent(prev, stored) ? prev : stored))
      applyAccentToDocument(stored ?? siteDefault)
    }

    syncFromStorage()

    const onCustomChange = () => {
      const stored = readLocalAccentOverride()
      setLocalOverride(prev => (sameStoredAccent(prev, stored) ? prev : stored))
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
  const hasOverride = localOverride !== null && !isSameAccentTheme(localOverride, siteDefault)

  function setAccent(next: AccentTheme) {
    // 若仅因中性态携带记忆色相而视觉上等于站点默认，仍保留本地记忆以免丢失色相；否则等于默认时清空覆写。
    const keepMemory = next.mode === 'neutral' && next.hue !== undefined
    const nextOverride = !keepMemory && isSameAccentTheme(next, siteDefault) ? null : next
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
    hasOverride,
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
    <Button
      type="button"
      variant="quiet"
      size="icon-sm"
      disabled={disabled}
      aria-label={label}
      title={label}
      onClick={onClick}
      className="-my-1 -ml-1"
    >
      <RotateCcwIcon className="size-3.5" aria-hidden="true" />
    </Button>
  )
}

function PreferenceSection({
  icon: Icon,
  label,
  htmlFor,
  resetAction,
  trailingAction,
  children,
}: {
  icon: LucideIcon
  label: string
  htmlFor?: string
  resetAction?: ReactNode
  trailingAction?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex h-6 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          {htmlFor ? (
            <label
              htmlFor={htmlFor}
              className="cursor-pointer truncate text-[13px] font-medium text-foreground"
            >
              {label}
            </label>
          ) : (
            <span className="truncate text-[13px] font-medium text-foreground">{label}</span>
          )}
          {resetAction}
        </div>
        {trailingAction}
      </div>
      {children}
    </div>
  )
}

/**
 * 访客通用本地偏好面板（4 项统一采用「上标题 + 标题后按需重置钮 + 下通栏 h-9 bg-muted/60 控件」）：
 * 1. 可扩展语言下拉选择器（通栏同材质 Select，展示各语言原生名 Autonym）
 * 2. OKLCH 色相强调（标题行右侧标准 Switch 开关 + 下方满宽预览/调色色带）
 * 3. 明暗主题三态切换（系统 / 浅色 / 深色，统一图标 + 文字）
 * 4. 减弱动效三态切换（系统 / 开启 / 关闭，统一图标 + 文字，与主题三列垂直对齐）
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
  const accentSwitchId = useId()
  const { siteDefault, hasOverride, effectiveAccent, setAccent, resetAccent } =
    useAccentPreference(defaultAccent)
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

  const currentTheme = (theme === 'light' || theme === 'dark' ? theme : 'system') as
    | 'system'
    | 'light'
    | 'dark'
  const themes: ReadonlyArray<{
    value: 'system' | 'light' | 'dark'
    label: string
    icon: LucideIcon
  }> = [
    { value: 'system', label: t.nav.themeSystem, icon: MonitorIcon },
    { value: 'light', label: t.nav.themeLight, icon: SunIcon },
    { value: 'dark', label: t.nav.themeDark, icon: MoonIcon },
  ]

  const motionOptions: ReadonlyArray<{
    value: ReducedMotionPreference
    label: string
    icon: LucideIcon
  }> = [
    { value: 'system', label: t.nav.motionSystem, icon: MonitorIcon },
    { value: 'reduce', label: t.nav.motionReduce, icon: CheckIcon },
    { value: 'normal', label: t.nav.motionNormal, icon: XIcon },
  ]

  const fallbackHue = siteDefault.hue ?? DEFAULT_BRAND_HUE
  const isAccentHue = effectiveAccent.mode === 'hue'
  const currentAccentHue = normalizeAccentHue(effectiveAccent.hue ?? fallbackHue)

  function handleAccentSwitchChange(checked: boolean) {
    if (checked) {
      if (isAccentHue) return
      setAccent({ mode: 'hue', hue: currentAccentHue })
    } else {
      if (!isAccentHue) return
      setAccent({ mode: 'neutral', hue: currentAccentHue })
    }
  }

  return (
    <div className="space-y-3.5">
      {/* 1. 可扩展语言下拉选择器（通栏同材质控件，避免截断并支持 N 种语言滚动扩展） */}
      <PreferenceSection
        icon={GlobeIcon}
        label={t.nav.language}
        htmlFor={localeSelectId}
        resetAction={
          <ResetButton
            visible={localePreference !== 'auto'}
            disabled={localePending}
            label={`${t.nav.resetToDefault}: ${t.nav.language}`}
            onClick={() => handleLocaleChange('auto')}
          />
        }
      >
        <Select
          value={localePreference}
          onValueChange={handleLocaleChange}
          disabled={localePending}
        >
          <SelectTrigger
            id={localeSelectId}
            aria-label={t.nav.language}
            aria-busy={localePending}
            className="h-9 w-full rounded-lg border-transparent bg-muted/60 px-3 text-[13px] shadow-none hover:bg-accent hover:text-accent-foreground dark:bg-muted/60 dark:hover:bg-accent"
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
      </PreferenceSection>

      {/* 2. OKLCH 色相强调：标题行右侧标准 Switch（关 = 纯中性，开 = 色相强调）+ 下方满宽预览/调色色带 */}
      <PreferenceSection
        icon={DropletIcon}
        label={t.nav.accentColor}
        htmlFor={accentSwitchId}
        resetAction={
          <ResetButton
            visible={hasOverride}
            label={t.nav.accentResetSiteDefault}
            onClick={resetAccent}
          />
        }
        trailingAction={
          <Switch
            id={accentSwitchId}
            checked={isAccentHue}
            onCheckedChange={handleAccentSwitchChange}
            aria-label={t.nav.accentColor}
          />
        }
      >
        <AccentHueBand
          value={effectiveAccent}
          fallbackHue={fallbackHue}
          onChange={setAccent}
        />
      </PreferenceSection>

      {/* 3. 独立明暗主题三态切换（与减弱动效相邻，三列对齐） */}
      <PreferenceSection
        icon={PaletteIcon}
        label={t.nav.theme}
        resetAction={
          <ResetButton
            visible={currentTheme !== 'system'}
            label={`${t.nav.resetToDefault}: ${t.nav.theme}`}
            onClick={() => setTheme('system')}
          />
        }
      >
        <ToggleGroup
          type="single"
          variant="segmented"
          aria-label={t.nav.theme}
          value={currentTheme}
          onValueChange={next => {
            if (next) setTheme(next)
          }}
          className="grid w-full grid-cols-3"
        >
          {themes.map(({ value: optionValue, label, icon: Icon }) => (
            <ToggleGroupItem key={optionValue} value={optionValue}>
              <Icon aria-hidden="true" />
              <span className="truncate">{label}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </PreferenceSection>

      {/* 4. 减弱动效本地偏好（系统居左，统一图标 + 文字） */}
      <PreferenceSection
        icon={BlendIcon}
        label={t.nav.reducedMotion}
        resetAction={
          <ResetButton
            visible={reducedMotion !== 'system'}
            label={`${t.nav.resetToDefault}: ${t.nav.reducedMotion}`}
            onClick={() => handleReducedMotionChange('system')}
          />
        }
      >
        <ToggleGroup
          type="single"
          variant="segmented"
          aria-label={t.nav.reducedMotion}
          value={reducedMotion}
          onValueChange={next => {
            if (next === 'system' || next === 'reduce' || next === 'normal') {
              handleReducedMotionChange(next)
            }
          }}
          className="grid w-full grid-cols-3"
        >
          {motionOptions.map(({ value: optionValue, label, icon: Icon }) => (
            <ToggleGroupItem key={optionValue} value={optionValue}>
              <Icon aria-hidden="true" />
              <span className="truncate">{label}</span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </PreferenceSection>
    </div>
  )
}
