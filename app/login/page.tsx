import type { Metadata, Route } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { HomeIcon } from 'lucide-react'
import { Focus } from '@/components/layout/canvas'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { getMessages, type Messages } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { getSiteUrl } from '@/lib/server/site-config'
import { getAuthSession, isGitHubOAuthConfigured } from '@/modules/auth/server/auth'
import { isDevTerminalAuthEnabled } from '@/modules/auth/server/dev-auth'
import { AuthButton } from '@/modules/auth/ui/auth-button'
import { LoginCard } from '@/modules/auth/ui/login-card'
import { UserAvatar } from '@/modules/auth/ui/user-avatar'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { DatabaseNotConfiguredNotice } from '@/modules/site/ui/database-notice'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).authUi.signInTitle }
}

function resolveOriginSafely() {
  try {
    return getSiteUrl().origin
  } catch {
    return ''
  }
}

/** 仅允许同站相对路径，防止开放重定向（Open Redirect）。 */
function resolveSafeNextPath(raw: string | undefined): string | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/\\')) {
    return undefined
  }
  if (trimmed === routes.login || trimmed.startsWith(`${routes.login}?`)) {
    return undefined
  }
  return trimmed
}

type LoginPageProps = {
  searchParams: Promise<{ error?: string; next?: string }>
}

function getSignInErrorMessage(error: string, t: Messages) {
  if (error === 'account_not_allowed') return t.authUi.errNotAllowed
  if (error === 'internal_server_error') return t.authUi.errServerUnavailable

  return t.authUi.errDefault
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  if (!isDatabaseConfigured()) {
    return (
      <Focus>
        <main>
          <DatabaseNotConfiguredNotice context="admin" />
        </main>
      </Focus>
    )
  }

  const [viewer, locale, params] = await Promise.all([
    getAuthSession(),
    getRequestLocale(),
    searchParams,
  ])
  const safeNext = resolveSafeNextPath(params.next)
  const { error } = params

  if (viewer?.isAdmin) {
    redirect((safeNext ?? routes.admin.home) as Route)
  }

  if (viewer && !viewer.isAdmin && safeNext && !safeNext.startsWith(routes.admin.home)) {
    redirect(safeNext as Route)
  }

  const t = getMessages(locale)
  const errorMessage = error ? getSignInErrorMessage(error, t) : null

  if (viewer && !viewer.isAdmin) {
    return (
      <main className="mx-auto flex min-h-[calc(100vh-8rem)] w-full max-w-md items-center px-4 py-12">
        <Card className="w-full gap-6 p-6 sm:p-8">
          <div className="flex flex-col items-center gap-3 text-center">
            <UserAvatar name={viewer.user.name} image={viewer.user.image} size="lg" />
            <div className="space-y-1">
              <h1 className="text-lg font-semibold tracking-tight text-foreground">
                {t.admin.memberTitle}
              </h1>
              <p className="text-sm text-muted-foreground">
                {viewer.user.name || 'GitHub member'} · {t.admin.memberDescription}
              </p>
            </div>
          </div>

          {errorMessage && (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <Button asChild variant="default" className="flex-1">
              <Link href={routes.home}>
                <HomeIcon aria-hidden="true" />
                <span>{t.admin.backToHome}</span>
              </Link>
            </Button>
            <div className="flex-1">
              <AuthButton action="sign-out" label={t.common.signOut} fullWidth />
            </div>
          </div>
        </Card>
      </main>
    )
  }

  const githubConfigured = isGitHubOAuthConfigured()
  const devAuthEnabled = isDevTerminalAuthEnabled()
  const siteOrigin = githubConfigured ? '' : resolveOriginSafely()

  return (
    <main className="mx-auto flex min-h-[calc(100vh-8rem)] w-full max-w-md items-center px-4 py-12">
      <LoginCard
        githubConfigured={githubConfigured}
        devAuthEnabled={devAuthEnabled}
        siteOrigin={siteOrigin}
        redirectTo={safeNext}
        errorMessage={errorMessage}
      />
    </main>
  )
}
