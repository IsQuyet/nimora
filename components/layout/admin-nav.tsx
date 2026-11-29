'use client'

import Link from 'next/link'
import type { Route } from 'next'
import { usePathname } from 'next/navigation'
import {
  ADMIN_SECTION_LINKS,
  isAdminSectionActive,
  isTopLevelAdminWorkspacePath,
} from '@/lib/admin-navigation'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'

/**
 * 后台顶层工作区统一导航栏。
 * 只在后台各板块根页面显示，保持登录页与文章聚焦编辑器不受干扰。
 */
export function AdminNav() {
  const pathname = usePathname()
  const { t } = useI18n()
  if (!isTopLevelAdminWorkspacePath(pathname)) return null

  const labelByHref: Record<string, string> = {
    [routes.admin.home]: t.admin.overview,
    [routes.admin.posts]: t.admin.posts,
    [routes.admin.media]: t.admin.media,
    [routes.admin.settings]: t.admin.settings,
  }

  return (
    <div className="border-b bg-muted/20">
      <nav
        aria-label={t.admin.sectionsNav}
        className="canvas flex items-center gap-1 overflow-x-auto py-2"
      >
        {ADMIN_SECTION_LINKS.map(section => {
          const active = isAdminSectionActive(section, pathname)
          return (
            <Link
              key={section.href}
              href={section.href as Route}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'shrink-0 rounded-full px-3.5 py-1.5 text-sm transition-colors',
                active
                  ? 'bg-background font-medium text-foreground shadow-xs ring-1 ring-border'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {labelByHref[section.href] ?? section.label}
            </Link>
          )
        })}
      </nav>
    </div>
  )
}
