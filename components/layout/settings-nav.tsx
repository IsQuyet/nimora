'use client'

import Link from 'next/link'
import type { Route } from 'next'
import { usePathname } from 'next/navigation'
import { ADMIN_SETTINGS_LINKS, isAdminSectionActive } from '@/lib/admin-navigation'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'

/**
 * 设置中心二级分段导航（Site / Homepage / Storage / Agent）。
 */
export function SettingsNav() {
  const pathname = usePathname()
  const { t } = useI18n()

  const labelByHref: Record<string, string> = {
    [routes.admin.settingsSite]: t.admin.settingsSite,
    [routes.admin.settingsHomepage]: t.admin.settingsHomepage,
    [routes.admin.settingsStorage]: t.admin.settingsStorage,
    [routes.admin.settingsAgent]: t.admin.settingsAgent,
  }

  return (
    <nav
      aria-label={t.admin.settingsNav}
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
            {labelByHref[section.href] ?? section.label}
          </Link>
        )
      })}
    </nav>
  )
}
