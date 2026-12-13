import Link from 'next/link'
import { ArrowLeftIcon } from 'lucide-react'
import { NimoraBrandIcon } from '@/components/icons/brand-icons'
import { Button } from '@/components/ui/button'
import { getMessages } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { normalizeAccentTheme } from '@/lib/theme-accent'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { PreferencesMenu } from '@/modules/preferences/ui/preferences-menu'
import { getSiteShell } from '@/modules/site/server/site'

/**
 * 登录页独立极简布局：保留品牌标识、返回首页入口与外观偏好设置，剥离公开站栏目与页脚干扰。
 */
export default async function LoginLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  const { profileName, preferences } = await getSiteShell()
  const locale = await getRequestLocale()
  const t = getMessages(locale)
  const siteAccent = normalizeAccentTheme(preferences.accent)

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 h-(--header-height) border-b bg-background/80 backdrop-blur-xl">
        <div className="canvas flex h-full items-center justify-between gap-2">
          <Link
            href={routes.home}
            className="inline-flex min-w-0 items-center gap-2 font-medium text-foreground transition-colors hover:text-foreground/80"
          >
            <NimoraBrandIcon className="size-5 shrink-0 text-foreground" />
            <span className="truncate">{profileName}</span>
          </Link>
          <div className="flex shrink-0 items-center gap-1">
            <Button asChild variant="ghost" size="sm">
              <Link href={routes.home}>
                <ArrowLeftIcon className="size-4" aria-hidden="true" />
                <span>{t.admin.backToHome}</span>
              </Link>
            </Button>
            <PreferencesMenu defaultAccent={siteAccent} />
          </div>
        </div>
      </header>
      <div className="flex flex-1 flex-col">{children}</div>
    </div>
  )
}
