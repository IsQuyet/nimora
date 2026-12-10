'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BookOpenIcon, ImagesIcon, MenuIcon, type LucideIcon } from 'lucide-react'
import { NimoraBrandIcon } from '@/components/icons/brand-icons'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { MEDIA_QUERIES } from '@/lib/breakpoints'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import { DESTINATIONS, isCurrent } from '../navigation'

// 页头从 md 起放得下精选栏目。更窄时全部栏目都在侧边导航里。
const everythingPinned = DESTINATIONS.every(destination => destination.pinned)

const iconByHref: Record<string, LucideIcon> = {
  [routes.blog]: BookOpenIcon,
  [routes.gallery]: ImagesIcon,
}

function useDestinationLabels(): Record<string, string> {
  const { t } = useI18n()
  return {
    [routes.blog]: t.nav.writing,
    [routes.gallery]: t.nav.gallery,
  }
}

/** 页头里的精选栏目。 */
export function PinnedNavigation() {
  const pathname = usePathname()
  const { t } = useI18n()
  const labels = useDestinationLabels()

  return (
    <nav aria-label={t.nav.mainNav} className="hidden items-center gap-1 md:flex">
      {DESTINATIONS.filter(destination => destination.pinned).map(destination => {
        const Icon = iconByHref[destination.href]
        return (
          <Link
            key={destination.href}
            href={destination.href}
            aria-current={isCurrent(destination, pathname) ? 'page' : undefined}
            className="inline-flex select-none items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm text-muted-foreground transition-colors outline-offset-2 outline-ring hover:bg-accent/60 hover:text-foreground focus-visible:outline-2 aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-accent-foreground"
          >
            {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
            <span>{labels[destination.href] ?? destination.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}

/** 侧边导航：纯粹收纳页头在窄屏隐藏的站内栏目，偏好设置已统一收口至顶栏 ⚙️ 入口。 */
export function NavigationDrawer({ title }: { title: string }) {
  const pathname = usePathname()
  const { t } = useI18n()
  const labels = useDestinationLabels()
  const [open, setOpen] = useState(false)

  // 视口放宽至桌面端（>= md / 52.5rem）且抽屉按钮已隐藏时自动关闭抽屉。
  useEffect(() => {
    if (!open || !everythingPinned || typeof window.matchMedia !== 'function') return
    const desktopQuery = window.matchMedia(MEDIA_QUERIES.desktop)
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setOpen(false)
    }
    desktopQuery.addEventListener('change', onChange)
    return () => desktopQuery.removeEventListener('change', onChange)
  }, [open])

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={t.nav.openNavigation}
          className={cn('-ml-2', everythingPinned && 'md:hidden')}
        >
          <MenuIcon />
        </Button>
      </SheetTrigger>
      <SheetContent className="w-72 max-w-[85vw] overflow-y-auto">
        <SheetTitle className="flex items-center gap-2">
          <NimoraBrandIcon className="size-4.5 shrink-0 text-foreground" />
          <span className="truncate">{title}</span>
        </SheetTitle>
        <SheetDescription className="sr-only">{t.nav.siteSections}</SheetDescription>
        <nav aria-label={t.nav.allSections} className="flex flex-col gap-1">
          {DESTINATIONS.map(destination => {
            const Icon = iconByHref[destination.href]
            return (
              <Link
                key={destination.href}
                href={destination.href}
                aria-current={isCurrent(destination, pathname) ? 'page' : undefined}
                onClick={() => setOpen(false)}
                className={cn(
                  'inline-flex select-none items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/85 transition-colors outline-offset-2 outline-ring hover:bg-accent/60 hover:text-foreground focus-visible:outline-2 aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground',
                  destination.pinned && 'md:hidden',
                )}
              >
                {Icon && <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />}
                <span>{labels[destination.href] ?? destination.label}</span>
              </Link>
            )
          })}
        </nav>
      </SheetContent>
    </Sheet>
  )
}
