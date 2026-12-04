'use client'
import Link from 'next/link'
import { GitHubBrandIcon, NimoraBrandIcon } from '@/components/icons/brand-icons'
import { TextLoop } from '@/components/motion/text-loop'
import { routes } from '@/lib/routes'

export function Footer() {
  return (
    <footer className="overflow-hidden border-t">
      <div className="canvas flex h-14 items-center justify-between gap-4">
        <Link
          href={routes.home}
          className="-mx-1.5 inline-flex items-center gap-2 rounded-md px-1.5 py-1 text-muted-foreground transition-colors outline-offset-2 outline-ring hover:text-foreground focus-visible:outline-2"
        >
          <NimoraBrandIcon className="size-4 shrink-0" />
          <TextLoop className="text-xs sm:text-sm">
            <span>© 2026 Nimora.</span>
            <span>Built with Motion-Primitives.</span>
          </TextLoop>
        </Link>
        <a
          href="https://github.com/IsQuyet/nimora"
          target="_blank"
          rel="noreferrer"
          aria-label="GitHub"
          className="-mx-1.5 inline-flex items-center rounded-md p-1.5 text-muted-foreground transition-colors outline-offset-2 outline-ring hover:text-foreground focus-visible:outline-2"
        >
          <GitHubBrandIcon className="size-4 shrink-0" aria-hidden="true" />
        </a>
      </div>
    </footer>
  )
}
