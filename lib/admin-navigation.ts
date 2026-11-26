import { routes } from './routes'

export type AdminSectionLink = {
  href: string
  label: string
  matchPrefixes?: readonly string[]
}

/** 后台顶层工作区栏目（由头像菜单与后台统一子导航条共享）。 */
export const ADMIN_SECTION_LINKS: readonly AdminSectionLink[] = [
  {
    href: routes.admin.home,
    label: 'Content',
    matchPrefixes: ['/admin/posts', routes.admin.import],
  },
  { href: routes.admin.gallery, label: 'Gallery' },
  { href: routes.admin.media, label: 'Media' },
  { href: routes.admin.homepage, label: 'Homepage' },
  { href: routes.admin.site, label: 'Site settings' },
  { href: routes.admin.agent, label: 'Agent' },
]

export function isTopLevelAdminWorkspacePath(pathname: string): boolean {
  return ADMIN_SECTION_LINKS.some(section => pathname === section.href)
}

export function isAdminSectionActive(section: AdminSectionLink, pathname: string): boolean {
  if (pathname === section.href) return true
  if (section.href !== routes.admin.home && pathname.startsWith(`${section.href}/`)) return true
  return section.matchPrefixes?.some(prefix => pathname === prefix || pathname.startsWith(`${prefix}/`)) ?? false
}
