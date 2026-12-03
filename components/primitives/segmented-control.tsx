'use client'

import type { ComponentType } from 'react'
import { cn } from '@/lib/utils'

export type SegmentedOption<T extends string> = {
  value: T
  label: string
  icon?: ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>
}

type SegmentedControlProps<T extends string> = {
  options: ReadonlyArray<SegmentedOption<T>>
  value: T
  onValueChange: (next: T) => void
  ariaLabel: string
  /**
   * - `fill`（默认）：独立通栏等分槽（`h-9 rounded-lg bg-muted/60 p-1`）；
   * - `inline`：嵌入外层同材质 `h-9` 容器内、按文案自适应宽度（避免英文等长拉伸）。
   */
  layout?: 'fill' | 'inline'
  className?: string
}

/**
 * 无业务通用分段切换原语：统一选中胶囊的强调色语义（`text-primary` + 柔和 `ring-primary/20`）与焦点环，
 * 供偏好设置与其它单选分段控件共享。
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  ariaLabel,
  layout = 'fill',
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      style={
        layout === 'fill'
          ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }
          : undefined
      }
      className={cn(
        layout === 'fill'
          ? 'grid h-9 gap-1 rounded-lg bg-muted/60 p-1'
          : 'inline-flex h-7 shrink-0 items-center gap-0.5',
        className,
      )}
    >
      {options.map(({ value: optionValue, label, icon: Icon }) => {
        const active = value === optionValue
        return (
          <button
            key={optionValue}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onValueChange(optionValue)}
            className={cn(
              'inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              active
                ? 'bg-background font-medium text-primary shadow-xs ring-1 ring-primary/20'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {Icon && <Icon className="size-3.5 shrink-0" aria-hidden="true" />}
            <span className={layout === 'fill' ? 'truncate' : undefined}>{label}</span>
          </button>
        )
      })}
    </div>
  )
}
