import { CornerDownLeftIcon } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'

export function FootnoteLink({
  identifier,
  index,
  number,
  onClick,
}: {
  identifier: string
  index: number
  number: number
  onClick?: (event: MouseEvent<HTMLAnchorElement>) => void
}) {
  return (
    <a
      data-footnote-ref=""
      id={`fnref-${identifier}-${index}`}
      href={`#fn-${identifier}`}
      aria-label={`Footnote ${number} (${identifier})`}
      title={onClick ? `[^${identifier}]` : undefined}
      onClick={onClick}
    >
      [{number}]
    </a>
  )
}

export function FootnoteBody({ identifier, number, count, children }: {
  identifier: string
  number: number
  count: number
  children: ReactNode
}) {
  return (
    <div data-footnote-definition="" id={`fn-${identifier}`} className="flex items-start gap-2 text-muted-foreground">
      <span contentEditable={false} className="w-5 shrink-0 select-none text-right font-normal tabular-nums">{number}.</span>
      <div className="min-w-0 flex-1 [&_p]:my-0">{children}</div>
      <span contentEditable={false}>
        {Array.from({ length: count }, (_, i) => (
          <a key={i} data-footnote-backref="" aria-label={`Back to reference ${i + 1}`} href={`#fnref-${identifier}-${i}`}>
            <CornerDownLeftIcon aria-hidden="true" size={14} />{i > 0 && <sup>{i + 1}</sup>}
          </a>
        ))}
      </span>
    </div>
  )
}
