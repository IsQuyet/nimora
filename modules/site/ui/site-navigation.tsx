'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BookOpenIcon, ImagesIcon, MenuIcon, SettingsIcon, type LucideIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import type { AccentTheme } from '@/lib/theme-accent'
import { cn } from '@/lib/utils'
import { DESTINATIONS, isCurrent } from '../navigation'
import { PreferencesPanel } from './preferences-panel'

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

/** 侧边导航：收着页头没有显示的栏目，移动端底部直出带清晰边界的 ⚙️ 偏好设置区。 */
export function NavigationDrawer({
  title,
  defaultAccent,
}: {
  title: string
  defaultAccent?: AccentTheme
}) {
  const pathname = usePathname()
  const { t } = useI18n()
  const labels = useDestinationLabels()
  const [open, setOpen] = useState(false)

  // 视口放宽至桌面端（>= md）且抽屉按钮已隐藏时自动关闭抽屉，避免移动端偏好区残留。
  useEffect(() => {
    if (!open || !everythingPinned || typeof window.matchMedia !== 'function') return
    const desktopQuery = window.matchMedia('(min-width: 768px)')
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
      <SheetContent className="overflow-y-auto">
        <SheetTitle>{title}</SheetTitle>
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
                  'inline-flex select-none items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm text-muted-foreground transition-colors outline-offset-2 outline-ring hover:bg-accent/60 hover:text-foreground focus-visible:outline-2 aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-accent-foreground',
                  destination.pinned && 'md:hidden',
                )}
              >
                {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
                <span>{labels[destination.href] ?? destination.label}</span>
              </Link>
            )
          })}
        </nav>

        {open && (
          <section
            aria-label={t.nav.preferences}
            className="mt-auto space-y-3 rounded-xl border border-border bg-muted/30 p-3.5 md:hidden"
          >
            <div className="flex items-center gap-2 text-xs font-medium text-foreground">
              <SettingsIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>{t.nav.preferences}</span>
            </div>
            <Separator />
            <PreferencesPanel defaultAccent={defaultAccent} />
          </section>
        )}
      </SheetContent>
    </Sheet>
  )
}
