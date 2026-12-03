'use client'

import { useId, type CSSProperties } from 'react'
import { RotateCcwIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { useI18n } from '@/lib/i18n'
import {
  DEFAULT_BRAND_HUE,
  normalizeAccentHue,
  type AccentTheme,
} from '@/lib/theme-accent'
import { cn } from '@/lib/utils'

type AccentHueBandProps = {
  value: AccentTheme
  onChange: (next: AccentTheme) => void
  /** 当模型中尚未记录过色相时从中性切至色相的回退色相。 */
  fallbackHue?: number
}

/**
 * 满宽 OKLCH 强调色预览与调色带（统一 h-9 bg-muted/60 托盘材质）：
 * - 中性态（开关关闭）呈现随明暗主题适配的中性实心条（纯预览，不可点击误触）；
 * - 色相态（开关开启）呈现 0–360° OKLCH 色相渐变与当前色相圆点滑块，支持拖动调色。
 */
export function AccentHueBand({
  value,
  onChange,
  fallbackHue = DEFAULT_BRAND_HUE,
}: AccentHueBandProps) {
  const { t } = useI18n()
  const isNeutral = value.mode === 'neutral'
  const currentHue = normalizeAccentHue(value.hue ?? fallbackHue)
  const indicatorRatio = currentHue / 360

  return (
    <div className="flex h-9 w-full items-center rounded-lg bg-muted/60 px-3">
      <div className="relative flex h-7 min-w-0 flex-1 items-center">
        <input
          type="range"
          min={0}
          max={360}
          step={1}
          disabled={isNeutral}
          aria-label={t.nav.accentHueSlider}
          aria-valuetext={isNeutral ? t.nav.accentModeNeutral : `${currentHue}°`}
          value={currentHue}
          onChange={event => {
            onChange({ mode: 'hue', hue: normalizeAccentHue(Number(event.target.value)) })
          }}
          className={cn(
            'peer absolute inset-0 z-10 h-full w-full opacity-0',
            isNeutral ? 'pointer-events-none cursor-default' : 'cursor-pointer',
          )}
        />
        <div
          aria-hidden="true"
          className={cn(
            'relative h-2 w-full rounded-full transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background',
            isNeutral ? 'bg-foreground' : 'accent-hue-band',
          )}
        >
          {!isNeutral && (
            <span
              style={{
                left: `calc(8px + (100% - 16px) * ${indicatorRatio})`,
                '--slider-hue': String(currentHue),
              } as CSSProperties}
              className="accent-hue-thumb pointer-events-none absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full"
            />
          )}
        </div>
      </div>
    </div>
  )
}

type AccentPaletteControlsProps = {
  value: AccentTheme
  onChange: (next: AccentTheme) => void
  /** 是否存在区别于站点默认值的本地覆写；传入 onReset 时展示恢复按钮。 */
  hasOverride?: boolean
  onReset?: () => void
  /** 当模型中尚未记录过色相时从中性切至色相的回退色相。 */
  fallbackHue?: number
  /** 可选紧凑模式（用于访客偏好浮层）。 */
  compact?: boolean
}

/**
 * 独立完整的 OKLCH 色相强调控件（供站点设置页等独立表单直接复用）：
 * - 标题行左侧为名称与按需重置钮，右侧为标准 Switch 开关（关 = 纯中性，开 = 色相强调并无损保留上次色相）；
 * - 下方为满宽 h-9 预览/调色色带。
 */
export function AccentPaletteControls({
  value,
  onChange,
  hasOverride = false,
  onReset,
  fallbackHue = DEFAULT_BRAND_HUE,
  compact = false,
}: AccentPaletteControlsProps) {
  const { t } = useI18n()
  const switchId = useId()
  const isNeutral = value.mode === 'neutral'
  const currentHue = normalizeAccentHue(value.hue ?? fallbackHue)

  function handleCheckedChange(checked: boolean) {
    if (checked) {
      if (!isNeutral) return
      onChange({ mode: 'hue', hue: currentHue })
    } else {
      if (isNeutral) return
      onChange({ mode: 'neutral', hue: currentHue })
    }
  }

  return (
    <div className={cn('w-full space-y-2', !compact && 'max-w-md')}>
      <div className="flex h-6 items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <label
            htmlFor={switchId}
            className="cursor-pointer truncate text-[13px] font-medium text-foreground"
          >
            {t.nav.accentColor}
          </label>
          {onReset && hasOverride && (
            <Button
              type="button"
              variant="quiet"
              size="icon-sm"
              aria-label={t.nav.accentResetSiteDefault}
              title={t.nav.accentResetSiteDefault}
              onClick={onReset}
              className="-my-1 -ml-1"
            >
              <RotateCcwIcon className="size-3.5" aria-hidden="true" />
            </Button>
          )}
        </div>
        <Switch
          id={switchId}
          checked={!isNeutral}
          onCheckedChange={handleCheckedChange}
          aria-label={t.nav.accentColor}
        />
      </div>
      <AccentHueBand value={value} onChange={onChange} fallbackHue={fallbackHue} />
    </div>
  )
}
