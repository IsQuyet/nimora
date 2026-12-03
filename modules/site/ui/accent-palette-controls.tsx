'use client'

import type { CSSProperties } from 'react'
import { CheckIcon, RotateCcwIcon } from 'lucide-react'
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
  /** 可选紧凑模式（用于顶栏下拉弹层）。 */
  compact?: boolean
}

/**
 * 极简 OKLCH 强调色调色控件（单条 0–360° 色相滑块 + 圆形纯中性切换钮）：
 * 拖动滑块即刻启用对应色相，点击右侧圆形中性钮一键回到纯纸墨黑白灰。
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
    <div className={cn('space-y-2', !compact && 'max-w-md')}>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="font-medium text-muted-foreground">{t.nav.accentColor}</span>
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs tabular-nums text-foreground">
            {isNeutral ? t.nav.accentNeutral : `${value.hue}°`}
          </span>
          {onReset && hasOverride && (
            <button
              type="button"
              aria-label={t.nav.accentResetSiteDefault}
              title={t.nav.accentResetSiteDefault}
              onClick={onReset}
              className="inline-flex size-5 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <RotateCcwIcon className="size-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      <div className="flex items-center gap-3">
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
          className={cn(
            'accent-hue-slider min-w-0 flex-1 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            isNeutral && 'opacity-50 hover:opacity-100 focus-visible:opacity-100',
          )}
        />
        <button
          type="button"
          aria-label={t.nav.accentNeutral}
          aria-pressed={isNeutral}
          title={t.nav.accentNeutral}
          onClick={() => onChange({ mode: 'neutral' })}
          className={cn(
            'relative inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-foreground text-background transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            isNeutral && 'ring-2 ring-ring ring-offset-2 ring-offset-background',
          )}
        >
          {isNeutral && <CheckIcon className="size-3.5" aria-hidden="true" />}
        </button>
      </div>
    </div>
  )
}
