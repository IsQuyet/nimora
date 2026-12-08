import type { Metadata, Route } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { HomeIcon } from 'lucide-react'
import { NimoraBrandIcon } from '@/components/icons/brand-icons'
import { Focus } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { getMessages, type Messages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { getAuthSession, isGitHubOAuthConfigured } from '@/modules/auth/server/auth'
import { ensureDevLoginChallenge, isDevTerminalAuthEnabled } from '@/modules/auth/server/dev-auth'
import { AdminOAuthSetupGuide } from '@/modules/auth/ui/admin-setup-tools'
import { AuthButton } from '@/modules/auth/ui/auth-button'
import { DevTerminalLogin } from '@/modules/auth/ui/dev-terminal-login'
import { DatabaseNotConfiguredNotice } from '@/modules/site/ui/database-notice'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { getSiteUrl } from '@/lib/server/site-config'
import { routes } from '@/lib/routes'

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

  if (viewer && !viewer.isAdmin) {
    return (
      <Focus>
        <main>
          <div className="mb-4">
            <NimoraBrandIcon className="size-8 text-foreground" />
          </div>
          <PageHeader
            title={t.admin.memberTitle}
            description={
              <p>
                {viewer.user.name || 'GitHub member'} · {t.admin.memberDescription}
              </p>
            }
          />
          <div className="space-y-4">
            {error && (
              <p role="alert" className="text-sm text-muted-foreground">
                {getSignInErrorMessage(error, t)}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <AuthButton action="sign-out" label={t.common.signOut} />
              <MagneticButton asChild variant="outline">
                <Link href={routes.home}>
                  <HomeIcon aria-hidden="true" />
                  <span>{t.admin.backToHome}</span>
                </Link>
              </MagneticButton>
            </div>
          </div>
        </main>
      </Focus>
    )
  }

  const githubConfigured = isGitHubOAuthConfigured()
  const devAuthEnabled = isDevTerminalAuthEnabled()
  if (devAuthEnabled) {
    ensureDevLoginChallenge()
  }
  const siteOrigin = githubConfigured ? '' : resolveOriginSafely()

  return (
    <Focus>
      <main>
        <div className="mb-4">
          <NimoraBrandIcon className="size-8 text-foreground" />
        </div>
        <PageHeader
          title={t.authUi.signInTitle}
          description={<p>{t.authUi.signInDesc}</p>}
        />
        <div className="space-y-6">
          {devAuthEnabled && <DevTerminalLogin redirectTo={safeNext} />}
          {githubConfigured ? (
            <AuthButton
              action="sign-in"
              callbackURL={safeNext ?? routes.admin.home}
              errorCallbackURL={routes.login}
              label={t.common.signInWithGithub}
            />
          ) : devAuthEnabled ? (
            <details className="rounded-xl border border-border/70 bg-muted/20 px-4 py-3">
              <summary className="cursor-pointer text-sm font-medium text-muted-foreground hover:text-foreground">
                {t.authUi.devLoginOAuthGuideSummary}
              </summary>
              <div className="mt-4">
                <AdminOAuthSetupGuide fallbackOrigin={siteOrigin} />
              </div>
            </details>
          ) : (
            <AdminOAuthSetupGuide fallbackOrigin={siteOrigin} />
          )}
          {error && (
            <p role="alert" className="text-sm text-muted-foreground">
              {getSignInErrorMessage(error, t)}
            </p>
          )}
        </div>
      </main>
    </Focus>
  )
}
