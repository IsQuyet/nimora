import { routes } from './routes'

export type AdminSectionLink = {
  href: string
  label: string
  matchPrefixes?: readonly string[]
}

/** 后台顶层工作区栏目（Overview 仪表盘 + Posts + Media + Settings 统一配置中心）。 */
export const ADMIN_SECTION_LINKS: readonly AdminSectionLink[] = [
  { href: routes.admin.home, label: 'Overview' },
  {
    href: routes.admin.posts,
    label: 'Posts',
    matchPrefixes: [routes.admin.import, routes.admin.comments],
  },
  { href: routes.admin.media, label: 'Media' },
  { href: routes.admin.settings, label: 'Settings' },
]

export const ADMIN_SETTINGS_LINKS: readonly AdminSectionLink[] = [
  { href: routes.admin.settingsSite, label: 'Site' },
  { href: routes.admin.settingsHomepage, label: 'Homepage' },
  { href: routes.admin.settingsStorage, label: 'Storage' },
  { href: routes.admin.settingsAgent, label: 'Agent' },
]

export function isTopLevelAdminWorkspacePath(pathname: string): boolean {
  return (
    pathname === routes.admin.home ||
    pathname === routes.admin.posts ||
    pathname === routes.admin.comments ||
    pathname === routes.admin.media ||
    pathname === routes.admin.settings ||
    pathname.startsWith(`${routes.admin.settings}/`)
  )
}

export function isAdminSectionActive(section: AdminSectionLink, pathname: string): boolean {
  if (pathname === section.href) return true
  if (section.href !== routes.admin.home && pathname.startsWith(`${section.href}/`)) return true
  return section.matchPrefixes?.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)) ?? false
}
