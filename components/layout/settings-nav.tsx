'use client'

import Link from 'next/link'
import type { Route } from 'next'
import { usePathname } from 'next/navigation'
import {
  BotIcon,
  GlobeIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SlidersHorizontalIcon,
  type LucideIcon,
} from 'lucide-react'
import { ADMIN_SETTINGS_LINKS, isAdminSectionActive } from '@/lib/admin-navigation'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'

const iconByHref: Record<string, LucideIcon> = {
  [routes.admin.settingsSite]: GlobeIcon,
  [routes.admin.settingsPreferences]: SlidersHorizontalIcon,
  [routes.admin.settingsAgent]: BotIcon,
  [routes.admin.settingsAccess]: ShieldAlertIcon,
  [routes.admin.settingsSystem]: ShieldCheckIcon,
}

/**
 * 设置中心二级分段导航（Site / Preferences / Agent / Access / System）。
 */
export function SettingsNav() {
  const pathname = usePathname()
  const { t } = useI18n()

  const labelByHref: Record<string, string> = {
    [routes.admin.settingsSite]: t.admin.settingsSite,
    [routes.admin.settingsPreferences]: t.admin.settingsPreferences,
    [routes.admin.settingsAgent]: t.admin.settingsAgent,
    [routes.admin.settingsAccess]: t.admin.settingsAccess,
    [routes.admin.settingsSystem]: t.admin.settingsSystem,
  }

  return (
    <nav
      aria-label={t.admin.settingsNav}
      className="mb-8 flex flex-wrap items-center gap-1.5 border-b pb-3"
    >
      {ADMIN_SETTINGS_LINKS.map(section => {
        const active = isAdminSectionActive(section, pathname)
        const Icon = iconByHref[section.href]
        return (
          <Link
            key={section.href}
            href={section.href as Route}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'inline-flex select-none items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm transition-colors outline-offset-2 outline-ring focus-visible:outline-2',
              active
                ? 'bg-primary font-medium text-primary-foreground'
                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
            )}
          >
            {Icon && <Icon className="size-4 shrink-0" aria-hidden="true" />}
            <span>{labelByHref[section.href] ?? section.label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
