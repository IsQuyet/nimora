'use client'

import { useEffect, useState, type ReactNode } from 'react'
import type { Route } from 'next'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  ArrowUpRightIcon,
  BookOpenIcon,
  FilePlusIcon,
  FilesIcon,
  FileUpIcon,
  ImageIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MenuIcon,
  MessageSquareIcon,
  SettingsIcon,
  type LucideIcon,
} from 'lucide-react'
import { NimoraBrandIcon } from '@/components/icons/brand-icons'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import {
  ADMIN_PRIMARY_LINKS,
  isAdminSectionActive,
  type AdminPrimaryNavKey,
} from '@/lib/admin-navigation'
import { MEDIA_QUERIES } from '@/lib/breakpoints'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { authClient } from '@/modules/auth/client'
import { signOut } from '@/modules/auth/ui/sign-out'
import { UserAvatar } from '@/modules/auth/ui/user-avatar'

const iconByKey: Record<AdminPrimaryNavKey, LucideIcon> = {
  overview: LayoutDashboardIcon,
  posts: FilesIcon,
  media: ImageIcon,
  comments: MessageSquareIcon,
  settings: SettingsIcon,
}

type AdminHeaderProps = {
  siteTitle: string
  user: {
    name?: string | null
    image?: string | null
  }
  agentSlot?: ReactNode
  preferencesSlot?: ReactNode
}

/**
 * 独立后台管理顶栏（Admin Shell）：
 * - 左侧：窄屏抽屉触发器 + 站点品牌与「后台」标识 + 5 个平级工作区主导航。
 * - 右侧：查看前台 + AI 助手抽屉 + 偏好设置 + 管理员真实头像菜单（新建/导入/指南/退出）。
 */
export function AdminHeader({ siteTitle, user, agentSlot, preferencesSlot }: AdminHeaderProps) {
  const pathname = usePathname()
  const router = useRouter()
  const session = authClient.useSession()
  const { t } = useI18n()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [signOutFailed, setSignOutFailed] = useState(false)

  useEffect(() => {
    if (!drawerOpen || typeof window.matchMedia !== 'function') return
    const desktopQuery = window.matchMedia(MEDIA_QUERIES.desktop)
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setDrawerOpen(false)
    }
    desktopQuery.addEventListener('change', onChange)
    return () => desktopQuery.removeEventListener('change', onChange)
  }, [drawerOpen])

  const labelByKey: Record<AdminPrimaryNavKey, string> = {
    overview: t.admin.overview,
    posts: t.admin.posts,
    media: t.admin.mediaAndGallery,
    comments: t.admin.comments,
    settings: t.admin.settings,
  }

  const displayName = user.name || t.common.adminLabel

  async function handleSignOut() {
    if (!(await signOut())) {
      setSignOutFailed(true)
      toast.error(t.admin.signOutFailed)
      return
    }
    await session.refetch()
    router.replace(routes.login)
    router.refresh()
  }

  return (
    <header className="sticky top-0 z-40 h-(--header-height) border-b bg-background/80 backdrop-blur-xl">
      <div className="canvas flex h-full items-center gap-2">
        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              aria-label={t.admin.openAdminNav}
              className="-ml-2 md:hidden"
            >
              <MenuIcon />
            </Button>
          </SheetTrigger>
          <SheetContent className="w-72 max-w-[85vw] overflow-y-auto">
            <SheetTitle className="flex items-center gap-2">
              <NimoraBrandIcon className="size-4.5 shrink-0 text-foreground" />
              <span className="truncate">{siteTitle}</span>
              <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                {t.admin.workspaceBadge}
              </span>
            </SheetTitle>
            <SheetDescription className="sr-only">{t.admin.adminNav}</SheetDescription>
            <nav aria-label={t.admin.adminNav} className="flex flex-col gap-1">
              {ADMIN_PRIMARY_LINKS.map(item => {
                const Icon = iconByKey[item.key]
                return (
                  <Link
                    key={item.key}
                    href={item.href as Route}
                    aria-current={isAdminSectionActive(item, pathname) ? 'page' : undefined}
                    onClick={() => setDrawerOpen(false)}
                    className="inline-flex select-none items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/85 transition-colors outline-offset-2 outline-ring hover:bg-accent/60 hover:text-foreground focus-visible:outline-2 aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
                  >
                    <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span>{labelByKey[item.key]}</span>
                  </Link>
                )
              })}
              <div className="my-2 border-t" />
              <Link
                href={routes.admin.guide}
                aria-current={pathname === routes.admin.guide ? 'page' : undefined}
                onClick={() => setDrawerOpen(false)}
                className="inline-flex select-none items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/85 transition-colors outline-offset-2 outline-ring hover:bg-accent/60 hover:text-foreground focus-visible:outline-2 aria-[current=page]:bg-accent aria-[current=page]:text-accent-foreground"
              >
                <BookOpenIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>{t.admin.guide}</span>
              </Link>
              <Link
                href={routes.home}
                onClick={() => setDrawerOpen(false)}
                className="inline-flex select-none items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium text-foreground/85 transition-colors outline-offset-2 outline-ring hover:bg-accent/60 hover:text-foreground focus-visible:outline-2"
              >
                <ArrowUpRightIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>{t.admin.viewSite}</span>
              </Link>
            </nav>
          </SheetContent>
        </Sheet>

        <Link
          href={routes.admin.home}
          className="mr-2 inline-flex min-w-0 items-center gap-2 font-medium sm:mr-4"
        >
          <NimoraBrandIcon className="size-5 shrink-0 text-foreground" />
          <span className="truncate">{siteTitle}</span>
          <span className="hidden rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground sm:inline-flex">
            {t.admin.workspaceBadge}
          </span>
        </Link>

        <nav aria-label={t.admin.adminNav} className="hidden items-center gap-1 md:flex">
          {ADMIN_PRIMARY_LINKS.map(item => {
            const Icon = iconByKey[item.key]
            return (
              <Link
                key={item.key}
                href={item.href as Route}
                aria-current={isAdminSectionActive(item, pathname) ? 'page' : undefined}
                className="inline-flex select-none items-center gap-1.5 rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors outline-offset-2 outline-ring hover:bg-accent/60 hover:text-foreground focus-visible:outline-2 aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-accent-foreground"
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span>{labelByKey[item.key]}</span>
              </Link>
            )
          })}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1">
          <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex">
            <Link href={routes.home}>
              <span>{t.admin.viewSite}</span>
              <ArrowUpRightIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
            </Link>
          </Button>
          {agentSlot}
          {preferencesSlot}
          <DropdownMenu onOpenChange={() => setSignOutFailed(false)}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="rounded-full p-0"
                aria-label={t.admin.adminMenu}
              >
                <UserAvatar name={user.name} image={user.image} size="md" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56">
              <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
                <UserAvatar name={user.name} image={user.image} size="sm" />
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium text-foreground">{displayName}</span>
                  <span className="truncate text-xs font-normal text-muted-foreground">
                    {t.admin.adminRoleLabel}
                  </span>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href={routes.admin.newPost}>
                  <FilePlusIcon />
                  {t.admin.newDraft}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={routes.admin.import}>
                  <FileUpIcon />
                  {t.admin.importMarkdown}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={routes.admin.guide}>
                  <BookOpenIcon />
                  {t.admin.guide}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href={routes.home}>
                  <ArrowUpRightIcon />
                  {t.admin.viewSite}
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={event => {
                  event.preventDefault()
                  void handleSignOut()
                }}
              >
                <LogOutIcon />
                {t.common.signOut}
              </DropdownMenuItem>
              {signOutFailed && (
                <p role="alert" className="max-w-56 px-2.5 py-1.5 text-sm text-destructive">
                  {t.admin.signOutFailed}
                </p>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
