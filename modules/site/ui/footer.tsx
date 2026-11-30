'use client'
import { TextLoop } from '@/components/motion/text-loop'

export function Footer() {
  return (
    <footer className="overflow-hidden border-t">
      <div className="canvas flex h-14 items-center">
        <a href="https://github.com/IsQuyet/nimora" target="_blank" rel="noreferrer">
          <TextLoop className="text-xs text-muted-foreground sm:text-sm">
            <span>© 2026 Nimora.</span>
            <span>Built with Motion-Primitives.</span>
          </TextLoop>
        </a>
      </div>
    </footer>
  )
}
