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
 * 无业务通用分段切换原语：选中项保持干净纸底卡片，未选中项悬停复用 `<Button variant="ghost">` 同款
 * `hover:bg-accent hover:text-accent-foreground` 强调色反馈，供偏好设置与其它单选分段控件共享。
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
              'inline-flex h-7 items-center justify-center gap-1.5 rounded-md px-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
              active
                ? 'cursor-default bg-background font-medium text-foreground shadow-xs'
                : 'cursor-pointer text-muted-foreground hover:bg-accent hover:text-accent-foreground',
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
