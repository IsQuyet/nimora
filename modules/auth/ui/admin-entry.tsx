'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { toast } from 'sonner'
import {
  BookOpenIcon,
  FilePlusIcon,
  FilesIcon,
  FileUpIcon,
  ImageIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MessageSquareIcon,
  Settings2Icon,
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

/**
 * 页头的管理入口。未登录时是通向管理页的链接，登录后是完整管理菜单。
 * 登录状态在浏览器里读取，页面的服务器输出对所有访客相同。入口是否显示不决定权限，权限由服务器检查。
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
        <Link href={routes.admin.home} aria-label={t.nav.admin}>
          <UserRoundIcon />
        </Link>
      </Button>
    )
  }

  const isAdmin = isAdminViewer(viewer)
  const blocked = isBlockedViewer(viewer)

  async function handleSignOut() {
    if (!(await signOut())) {
      setFailed(true)
      toast.error(t.admin.signOutFailed)
      return
    }
    if (pathname.startsWith(routes.admin.home)) router.replace(routes.admin.login)
    await session.refetch()
    router.refresh()
  }

  if (!isAdmin) {
    return (
      <DropdownMenu onOpenChange={() => setFailed(false)}>
        <DropdownMenuTrigger asChild>
          <Button variant="secondary" size="icon" aria-label={t.admin.accountMenu}>
            <UserRoundIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent className="min-w-52">
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            <span className="truncate">{viewer.user?.name || 'Member'}</span>
            <span className="text-xs font-normal text-muted-foreground">
              {blocked ? t.admin.accountRestricted : t.admin.signedInWithGithub}
            </span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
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

  return (
    <DropdownMenu onOpenChange={() => setFailed(false)}>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" size="icon" aria-label={t.admin.adminMenu}>
          <UserRoundIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-52">
        <DropdownMenuLabel>{t.admin.overview}</DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link href={routes.admin.home} aria-current={pathname === routes.admin.home ? 'page' : undefined}>
            <LayoutDashboardIcon />
            {t.admin.overview}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link
            href={routes.admin.posts}
            aria-current={
              pathname === routes.admin.posts ||
              (pathname.startsWith(`${routes.admin.posts}/`) && pathname !== routes.admin.newPost)
                ? 'page'
                : undefined
            }
          >
            <FilesIcon />
            {t.admin.posts}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={routes.admin.newPost} aria-current={pathname === routes.admin.newPost ? 'page' : undefined}>
            <FilePlusIcon />
            {t.admin.newDraft}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={routes.admin.import} aria-current={pathname === routes.admin.import ? 'page' : undefined}>
            <FileUpIcon />
            {t.admin.importMarkdown}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={routes.admin.media} aria-current={pathname === routes.admin.media ? 'page' : undefined}>
            <ImageIcon />
            {t.admin.mediaAndGallery}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={routes.admin.comments} aria-current={pathname === routes.admin.comments ? 'page' : undefined}>
            <MessageSquareIcon />
            {t.admin.comments}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link
            href={routes.admin.settingsSite}
            aria-current={pathname.startsWith(routes.admin.settings) ? 'page' : undefined}
          >
            <Settings2Icon />
            {t.admin.settings}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={routes.admin.guide} aria-current={pathname === routes.admin.guide ? 'page' : undefined}>
            <BookOpenIcon />
            {t.admin.guide}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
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
