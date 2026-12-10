import type { ReactNode } from 'react'
import Link from 'next/link'
import { NimoraBrandIcon } from '@/components/icons/brand-icons'
import { AdminEntry } from '@/modules/auth/ui/admin-entry'
import { PreferencesMenu } from '@/modules/preferences/ui/preferences-menu'
import { SearchTrigger } from '@/modules/search/ui/search-command'
import { routes } from '@/lib/routes'
import type { AccentTheme } from '@/lib/theme-accent'
import { DEFAULT_PROFILE } from '../data'
import { NavigationDrawer, PinnedNavigation } from './site-navigation'

export function Header({
  title = DEFAULT_PROFILE.name,
  defaultAccent,
  agentSlot,
}: {
  title?: string
  defaultAccent?: AccentTheme
  agentSlot?: ReactNode
}) {
  return (
    <header className="sticky top-0 z-40 h-(--header-height) border-b bg-background/80 backdrop-blur-xl">
      <div className="canvas flex h-full items-center gap-2">
        <NavigationDrawer title={title} />
        <Link
          href={routes.home}
          className="mr-2 inline-flex min-w-0 items-center gap-2 font-medium sm:mr-4"
        >
          <NimoraBrandIcon className="size-5 shrink-0 text-foreground" />
          <span className="truncate">{title}</span>
        </Link>
        <PinnedNavigation />
        <div className="ml-auto flex shrink-0 items-center gap-1">
          <SearchTrigger />
          {agentSlot}
          <PreferencesMenu defaultAccent={defaultAccent} />
          <AdminEntry />
        </div>
      </div>
    </header>
  )
}
