'use client'

import type { CSSProperties } from 'react'
import { RotateCcwIcon } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import {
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
  /** 当模型中尚未记录过色相时从中性切至色相的回退色相。 */
  fallbackHue?: number
  /** 可选紧凑模式（用于访客偏好浮层）。 */
  compact?: boolean
  /** 隐藏内置标题行（由外层偏好设置面板统一渲染图标标题与重置钮时使用）。 */
  hideHeader?: boolean
}

/**
 * 极简 OKLCH 强调色控件（与主题/动效同风格的两态分段开关 + 细条预览颜色带）：
 * - 左侧「中性 | 色相」分段开关负责在纯中性与色相间无损切换，数据模型直接保留上次色相；
 * - 中性模式下右侧细带呈现随明暗主题适配的中性前景色（纯预览，不可点击误触）；
 * - 色相模式下右侧细带呈现 0–360° OKLCH 色相渐变，对应位置展示中性色圆点滑块并支持拖动调色。
 */
export function AccentPaletteControls({
  value,
  onChange,
  hasOverride = false,
  onReset,
  fallbackHue = DEFAULT_BRAND_HUE,
  compact = false,
  hideHeader = false,
}: AccentPaletteControlsProps) {
  const { t } = useI18n()
  const isNeutral = value.mode === 'neutral'
  const currentHue = normalizeAccentHue(value.hue ?? fallbackHue)
  const indicatorRatio = currentHue / 360

  const modeOptions = [
    { id: 'neutral', label: t.nav.accentModeNeutral },
    { id: 'hue', label: t.nav.accentModeHue },
  ] as const

  function handleModeSelect(mode: 'neutral' | 'hue') {
    if (mode === 'neutral') {
      if (isNeutral) return
      onChange({ mode: 'neutral', hue: currentHue })
    } else {
      if (!isNeutral) return
      onChange({ mode: 'hue', hue: currentHue })
    }
  }

  const controlBar = (
    <div className="flex h-9 items-center gap-2.5 rounded-lg bg-muted/60 p-1 pr-3">
      {/* 与主题 / 减弱动效完全同风格的分段切换控件（按文案自适应宽度，避免英文拉宽挤占色带） */}
      <div
        role="radiogroup"
        aria-label={t.nav.accentModeLabel}
        className="inline-flex h-7 shrink-0 items-center gap-0.5"
      >
        {modeOptions.map(({ id, label }) => {
          const active = value.mode === id
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => handleModeSelect(id)}
              className={cn(
                'inline-flex h-7 cursor-pointer items-center justify-center rounded-md px-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                active
                  ? 'bg-background font-medium text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              <span>{label}</span>
            </button>
          )
        })}
      </div>

      {/* 细条预览颜色带：中性态显示随明暗主题适配的中性色且只读；色相态显示彩虹带 + 柔和中性圆点 */}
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

  if (hideHeader) {
    return controlBar
  }

  return (
    <div className={cn('space-y-2', !compact && 'max-w-md')}>
      <div className="flex h-6 items-center justify-between gap-2">
        <span className="text-[13px] font-medium text-foreground">{t.nav.accentColor}</span>
        {onReset && hasOverride && (
          <button
            type="button"
            aria-label={t.nav.accentResetSiteDefault}
            title={t.nav.accentResetSiteDefault}
            onClick={onReset}
            className="inline-flex size-6 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <RotateCcwIcon className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
      {controlBar}
    </div>
  )
}
