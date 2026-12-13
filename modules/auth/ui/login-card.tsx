'use client'

import { useState } from 'react'
import { Loader2Icon, TerminalIcon } from 'lucide-react'
import { toast } from 'sonner'
import { GitHubBrandIcon, NimoraBrandIcon } from '@/components/icons/brand-icons'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { AdminOAuthSetupGuide } from './admin-setup-tools'
import { AuthButton } from './auth-button'
import { DevTerminalLogin } from './dev-terminal-login'

export function LoginCard({
  githubConfigured,
  devAuthEnabled,
  siteOrigin,
  redirectTo,
  errorMessage,
}: {
  githubConfigured: boolean
  devAuthEnabled: boolean
  siteOrigin: string
  redirectTo?: string
  errorMessage?: string | null
}) {
  const { t } = useI18n()
  const [setupDialogOpen, setSetupDialogOpen] = useState(false)
  const [devModeOpen, setDevModeOpen] = useState(false)
  const [issuingDevCode, setIssuingDevCode] = useState(false)

  function handleUnconfiguredGithubClick() {
    toast.info(t.authUi.oauthNotConfiguredToast)
    setSetupDialogOpen(true)
  }

  async function handleOpenDevTerminal() {
    if (issuingDevCode) return
    setIssuingDevCode(true)
    try {
      const response = await fetch(routes.devLoginApi, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'issue' }),
      })
      if (!response.ok) {
        toast.error(t.authUi.devLoginErrFailed)
        return
      }
      toast.success(t.authUi.devLoginRefreshed)
      setDevModeOpen(true)
    } catch {
      toast.error(t.authUi.devLoginErrFailed)
    } finally {
      setIssuingDevCode(false)
    }
  }

  return (
    <>
      <Card className="w-full gap-6 p-6 sm:p-8">
        <div className="space-y-2 text-center">
          <div className="mx-auto inline-flex size-11 items-center justify-center rounded-2xl border bg-muted/40">
            <NimoraBrandIcon className="size-5 text-foreground" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-foreground">
            {t.authUi.signInTitle}
          </h1>
          <p className="text-sm text-muted-foreground">{t.authUi.signInDesc}</p>
        </div>

        {errorMessage && (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        {devModeOpen && devAuthEnabled ? (
          <DevTerminalLogin redirectTo={redirectTo} onBack={() => setDevModeOpen(false)} />
        ) : (
          <div className="space-y-4">
            {githubConfigured ? (
              <AuthButton
                action="sign-in"
                callbackURL={redirectTo ?? routes.admin.home}
                errorCallbackURL={routes.login}
                label={t.common.signInWithGithub}
                fullWidth
              />
            ) : (
              <div className="space-y-2">
                <Button
                  type="button"
                  className="w-full"
                  onClick={handleUnconfiguredGithubClick}
                >
                  <GitHubBrandIcon aria-hidden="true" />
                  <span>{t.common.signInWithGithub}</span>
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  {t.authUi.oauthNotConfiguredNotice}{' '}
                  <button
                    type="button"
                    onClick={() => setSetupDialogOpen(true)}
                    className="cursor-pointer font-medium text-foreground underline underline-offset-4 outline-offset-2 outline-ring focus-visible:outline-2"
                  >
                    {t.authUi.oauthNotConfiguredOpenGuide}
                  </button>
                </p>
              </div>
            )}

            {devAuthEnabled && (
              <>
                <div className="relative flex items-center py-1">
                  <div className="flex-1 border-t" />
                  <span className="px-3 text-xs text-muted-foreground">{t.authUi.orDivider}</span>
                  <div className="flex-1 border-t" />
                </div>

                <Button
                  type="button"
                  variant="outline"
                  className="w-full justify-center gap-2"
                  disabled={issuingDevCode}
                  onClick={() => void handleOpenDevTerminal()}
                >
                  {issuingDevCode ? (
                    <Loader2Icon className="animate-spin" aria-hidden="true" />
                  ) : (
                    <TerminalIcon aria-hidden="true" />
                  )}
                  <span>
                    {issuingDevCode ? t.authUi.devLoginIssuing : t.authUi.devLoginEnterBtn}
                  </span>
                  <Badge variant="outline" className="ml-1 font-mono text-[10px] font-normal">
                    {t.authUi.devLoginBadge}
                  </Badge>
                </Button>
              </>
            )}
          </div>
        )}
      </Card>

      {!githubConfigured && (
        <Dialog open={setupDialogOpen} onOpenChange={setSetupDialogOpen}>
          <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>{t.authUi.oauthSetupTitle}</DialogTitle>
              <DialogDescription>
                {t.authUi.oauthSetupDescPrefix} <code>/admin</code> {t.authUi.oauthSetupDescSuffix}
              </DialogDescription>
            </DialogHeader>
            <AdminOAuthSetupGuide fallbackOrigin={siteOrigin} />
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}
