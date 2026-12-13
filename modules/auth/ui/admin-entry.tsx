'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  FilePlusIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  UserRoundIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { authClient } from '../client'
import { isAdminViewer, isBlockedViewer, type ViewerSessionShape } from '../model'
import { signOut } from './sign-out'
import { UserAvatar } from './user-avatar'

/**
 * 公开站页头的账号与后台切换入口。
 * - 未登录：简洁图标链接至 /login。
 * - 普通成员：展示真实 GitHub 头像、昵称、状态与退出登录。
 * - 管理员：展示真实 GitHub 头像、身份与轻量切入入口（进入管理后台 / 新建草稿 / 退出登录）；
 *   完整后台工作区导航由独立后台壳 `AdminHeader` 承担。
 */
export function AdminEntry() {
  const router = useRouter()
  const pathname = usePathname()
  const session = authClient.useSession()
  const { t } = useI18n()
  const [failed, setFailed] = useState(false)

  const viewer = session.data as ViewerSessionShape | null | undefined
  if (!viewer) {
    return (
      <Button asChild variant="ghost" size="icon">
        <Link href={routes.login} aria-label={t.nav.admin}>
          <UserRoundIcon />
        </Link>
      </Button>
    )
  }

  const isAdmin = isAdminViewer(viewer)
  const blocked = isBlockedViewer(viewer)
  const displayName = viewer.user?.name || (isAdmin ? t.common.adminLabel : 'Member')
  const roleSubtitle = isAdmin
    ? t.admin.adminRoleLabel
    : blocked
      ? t.admin.accountRestricted
      : t.admin.signedInWithGithub

  async function handleSignOut() {
    if (!(await signOut())) {
      setFailed(true)
      toast.error(t.admin.signOutFailed)
      return
    }
    if (pathname.startsWith(routes.admin.home)) router.replace(routes.login)
    await session.refetch()
    router.refresh()
  }

  return (
    <DropdownMenu onOpenChange={() => setFailed(false)}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="rounded-full p-0"
          aria-label={isAdmin ? t.admin.adminMenu : t.admin.accountMenu}
        >
          <UserAvatar name={viewer.user?.name} image={viewer.user?.image} size="md" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
          <UserAvatar name={viewer.user?.name} image={viewer.user?.image} size="sm" />
          <div className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-medium text-foreground">{displayName}</span>
            <span className="truncate text-xs font-normal text-muted-foreground">
              {roleSubtitle}
            </span>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {isAdmin && (
          <>
            <DropdownMenuItem asChild>
              <Link href={routes.admin.home}>
                <LayoutDashboardIcon />
                {t.admin.enterAdmin}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href={routes.admin.newPost}>
                <FilePlusIcon />
                {t.admin.newDraft}
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem
          onSelect={event => {
            event.preventDefault()
            void handleSignOut()
          }}
        >
          <LogOutIcon />
          {t.common.signOut}
        </DropdownMenuItem>
        {failed && (
          <p role="alert" className="max-w-56 px-2.5 py-1.5 text-sm text-destructive">
            {t.admin.signOutFailed}
          </p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
