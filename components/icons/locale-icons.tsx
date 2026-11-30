import { useId, type SVGProps } from 'react'
import { GlobeIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export type LocaleFlagIconProps = SVGProps<SVGSVGElement> & {
  locale: string
}

/** 圆形地区旗帜 SVG 原语，图形路径取自 Circle Flags (MIT)。 */
export function LocaleFlagIcon({ locale, className, ...props }: LocaleFlagIconProps) {
  const clipId = useId()
  const normalized = locale.trim().toLowerCase()

  if (normalized === 'en' || normalized.startsWith('en-')) {
    return (
      <svg
        viewBox="0 0 512 512"
        aria-hidden="true"
        className={cn('size-4 shrink-0 rounded-full ring-1 ring-border/50', className)}
        {...props}
      >
        <clipPath id={clipId}>
          <circle cx="256" cy="256" r="256" />
        </clipPath>
        <g clipPath={`url(#${clipId})`}>
          <path fill="#eee" d="M0 0h512v512H0z" />
          <path
            fill="#0052b4"
            d="M336 0v108L444 0Zm176 68L404 176h108zM0 176h108L0 68ZM68 0l108 108V0Zm108 512V404L68 512ZM0 444l108-108H0Zm512-108H404l108 108Zm-68 176L336 404v108z"
          />
          <path
            fill="#d80027"
            d="M0 0v45l131 131h45L0 0zm208 0v208H0v96h208v208h96V304h208v-96H304V0h-96zm259 0L336 131v45L512 0h-45zM176 336 0 512h45l131-131v-45zm160 0 176 176v-45L381 336h-45z"
          />
        </g>
      </svg>
    )
  }

  if (normalized === 'zh' || normalized.startsWith('zh-')) {
    return (
      <svg
        viewBox="0 0 512 512"
        aria-hidden="true"
        className={cn('size-4 shrink-0 rounded-full ring-1 ring-border/50', className)}
        {...props}
      >
        <clipPath id={clipId}>
          <circle cx="256" cy="256" r="256" />
        </clipPath>
        <g clipPath={`url(#${clipId})`}>
          <path fill="#d80027" d="M0 0h512v512H0z" />
          <path
            fill="#ffda44"
            d="m140.1 155.8 22.1 68h71.5l-57.8 42.1 22.1 68-57.9-42-57.9 42 22.2-68-57.9-42.1H118zm163.4 240.7-16.9-20.8-25 9.7 14.5-22.5-16.9-20.9 25.9 6.9 14.6-22.5 1.4 26.8 26 6.9-25.1 9.6zm33.6-61 8-25.6-21.9-15.5 26.8-.4 7.9-25.6 8.7 25.4 26.8-.3-21.5 16 8.6 25.4-21.9-15.5zm45.3-147.6L370.6 212l19.2 18.7-26.5-3.8-11.8 24-4.6-26.4-26.6-3.8 23.8-12.5-4.6-26.5 19.2 18.7zm-78.2-73-2 26.7 24.9 10.1-26.1 6.4-1.9 26.8-14.1-22.8-26.1 6.4 17.3-20.5-14.2-22.7 24.9 10.1z"
          />
        </g>
      </svg>
    )
  }

  return <GlobeIcon className={cn('size-4 shrink-0 text-muted-foreground', className)} aria-hidden="true" {...props} />
}
