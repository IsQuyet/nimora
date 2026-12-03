'use client'

import type { CSSProperties } from 'react'
import { CheckIcon, RotateCcwIcon } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import {
  ACCENT_PRESETS,
  DEFAULT_BRAND_HUE,
  normalizeAccentHue,
  type AccentTheme,
} from '@/lib/theme-accent'
import { cn } from '@/lib/utils'

type AccentPaletteControlsProps = {
  value: AccentTheme
  onChange: (next: AccentTheme) => void
  /** 是否存在区别于站点默认值的本地覆写；传入 onReset 时展示恢复按钮。 */
  hasOverride?: boolean
  onReset?: () => void
  /** 可选紧凑模式（用于顶栏下拉弹层）。 */
  compact?: boolean
}

/**
 * 复用于顶栏外观弹层与后台站点设置的 OKLCH 强调色调色控件：
 * 支持纯中性纸墨模式、精选色相预设与 0–360° 连续色相滑块。
 */
export function AccentPaletteControls({
  value,
  onChange,
  hasOverride = false,
  onReset,
  compact = false,
}: AccentPaletteControlsProps) {
  const { t } = useI18n()
  const activeHue = value.mode === 'hue' ? value.hue : DEFAULT_BRAND_HUE
  const isNeutral = value.mode === 'neutral'

  return (
    <div className={cn('space-y-2.5', !compact && 'max-w-md')}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-muted-foreground">{t.nav.accentColor}</span>
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs tabular-nums text-foreground">
            {isNeutral ? t.nav.accentNeutral : `${value.hue}°`}
          </span>
          {onReset && hasOverride ? (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <RotateCcwIcon className="size-3" aria-hidden="true" />
              <span>{t.nav.accentResetSiteDefault}</span>
            </button>
          ) : onReset ? (
            <span className="text-muted-foreground/70">{t.nav.accentFollowingDefault}</span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-label={t.nav.accentNeutral}
          aria-pressed={isNeutral}
          title={t.nav.accentNeutral}
          onClick={() => onChange({ mode: 'neutral' })}
          className={cn(
            'relative inline-flex size-6 cursor-pointer items-center justify-center rounded-full border border-border bg-foreground text-background transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            isNeutral && 'ring-2 ring-ring ring-offset-2 ring-offset-background',
          )}
        >
          {isNeutral && <CheckIcon className="size-3.5" aria-hidden="true" />}
        </button>

        {ACCENT_PRESETS.map(preset => {
          const selected = value.mode === 'hue' && value.hue === preset.hue
          return (
            <button
              key={preset.id}
              type="button"
              aria-label={`${preset.hue}°`}
              aria-pressed={selected}
              title={`${preset.hue}°`}
              onClick={() => onChange({ mode: 'hue', hue: preset.hue })}
              style={{ '--swatch-hue': String(preset.hue) } as CSSProperties}
              className={cn(
                'accent-swatch-hue relative inline-flex size-6 cursor-pointer items-center justify-center rounded-full text-primary-foreground transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                selected && 'ring-2 ring-ring ring-offset-2 ring-offset-background',
              )}
            >
              {selected && <CheckIcon className="size-3.5" aria-hidden="true" />}
            </button>
          )
        })}
      </div>

      <input
        type="range"
        min={0}
        max={360}
        step={1}
        aria-label={t.nav.accentHueSlider}
        value={activeHue}
        style={{ '--slider-hue': String(activeHue) } as CSSProperties}
        onChange={event => {
          const nextHue = normalizeAccentHue(Number(event.target.value))
          onChange({ mode: 'hue', hue: nextHue })
        }}
        className="accent-hue-slider focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
      />
    </div>
  )
}
