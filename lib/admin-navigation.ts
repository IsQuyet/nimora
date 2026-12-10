import { routes } from './routes'

export type AdminSectionLink = {
  href: string
  label: string
  matchPrefixes?: readonly string[]
}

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
