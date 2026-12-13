import { routes } from './routes'

export type AdminSectionLink = {
  href: string
  label: string
  matchPrefixes?: readonly string[]
}

export type AdminPrimaryNavKey = 'overview' | 'posts' | 'media' | 'comments' | 'settings'

export type AdminPrimaryNavItem = AdminSectionLink & {
  key: AdminPrimaryNavKey
}

export const ADMIN_PRIMARY_LINKS: readonly AdminPrimaryNavItem[] = [
  { key: 'overview', href: routes.admin.home, label: 'Overview' },
  {
    key: 'posts',
    href: routes.admin.posts,
    label: 'Posts',
    matchPrefixes: [routes.admin.import],
  },
  { key: 'media', href: routes.admin.media, label: 'Media & Gallery' },
  { key: 'comments', href: routes.admin.comments, label: 'Comments' },
  {
    key: 'settings',
    href: routes.admin.settingsSite,
    label: 'Settings',
    matchPrefixes: [routes.admin.settings],
  },
]

export const ADMIN_SETTINGS_LINKS: readonly AdminSectionLink[] = [
  { href: routes.admin.settingsSite, label: 'Site' },
  { href: routes.admin.settingsPreferences, label: 'Preferences' },
  { href: routes.admin.settingsAgent, label: 'Agent' },
  { href: routes.admin.settingsAccess, label: 'Access' },
  { href: routes.admin.settingsSystem, label: 'System' },
]

export function isAdminSectionActive(section: AdminSectionLink, pathname: string): boolean {
  if (pathname === section.href) return true
  if (section.href !== routes.admin.home && pathname.startsWith(`${section.href}/`)) return true
  return section.matchPrefixes?.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)) ?? false
}
