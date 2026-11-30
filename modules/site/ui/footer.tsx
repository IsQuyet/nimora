'use client'
import { GitHubBrandIcon } from '@/components/icons/brand-icons'
import { TextLoop } from '@/components/motion/text-loop'

export function Footer() {
  return (
    <footer className="overflow-hidden border-t">
      <div className="canvas flex h-14 items-center">
        <a
          href="https://github.com/IsQuyet/nimora"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-2 rounded-md px-1.5 py-1 -mx-1.5 text-muted-foreground transition-colors outline-offset-2 outline-ring hover:text-foreground focus-visible:outline-2"
        >
          <GitHubBrandIcon className="size-4 shrink-0" aria-hidden="true" />
          <TextLoop className="text-xs sm:text-sm">
            <span>© 2026 Nimora.</span>
            <span>Built with Motion-Primitives.</span>
          </TextLoop>
        </a>
      </div>
    </footer>
  )
}
