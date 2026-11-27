'use client'

import Link from 'next/link'
import type { Route } from 'next'
import { usePathname } from 'next/navigation'
import { ADMIN_SETTINGS_LINKS, isAdminSectionActive } from '@/lib/admin-navigation'
import { cn } from '@/lib/utils'

/**
 * 设置中心二级分段导航（Site / Homepage / Storage / Agent）。
 */
export function SettingsNav() {
  const pathname = usePathname()

  return (
    <nav
      aria-label="Settings sections"
      className="mb-8 flex flex-wrap items-center gap-1 border-b pb-3"
    >
      {ADMIN_SETTINGS_LINKS.map(section => {
        const active = isAdminSectionActive(section, pathname)
        return (
          <Link
            key={section.href}
            href={section.href as Route}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'rounded-full px-3.5 py-1.5 text-sm transition-colors',
              active
                ? 'bg-primary text-primary-foreground font-medium'
                : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
            )}
          >
            {section.label}
          </Link>
        )
      })}
    </nav>
  )
}
