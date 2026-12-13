'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2Icon, LogOutIcon } from 'lucide-react'
import { toast } from 'sonner'
import { GitHubBrandIcon } from '@/components/icons/brand-icons'
import { authClient } from '../client'
import { signOut } from './sign-out'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'

type AuthButtonProps = {
  action: 'sign-in' | 'sign-out'
  callbackURL?: string
  errorCallbackURL?: string
  label?: string
  fullWidth?: boolean
}

export function AuthButton({
  action,
  callbackURL = routes.admin.home,
  errorCallbackURL = routes.login,
  label,
  fullWidth = false,
}: AuthButtonProps) {
  const router = useRouter()
  const { t } = useI18n()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  const isSignIn = action === 'sign-in'

  async function handleClick() {
    setPending(true)
    setError(false)
    let navigating = false

    try {
      if (isSignIn) {
        const result = await authClient.signIn.social({
          provider: 'github',
          callbackURL,
          errorCallbackURL,
        })
        if (result.error) {
          setError(true)
          toast.error(t.admin.signInFailed)
        } else if (result.data && 'redirect' in result.data && result.data.redirect) {
          navigating = true
        }
      } else {
        if (!(await signOut())) {
          setError(true)
          toast.error(t.admin.signOutCompleteFailed)
          return
        }
        router.replace(routes.login)
        router.refresh()
      }
    } catch {
      setError(true)
      toast.error(isSignIn ? t.admin.signInFailed : t.admin.signOutCompleteFailed)
    } finally {
      if (!navigating) setPending(false)
    }
  }

  return (
    <div className={fullWidth ? 'flex w-full flex-col gap-3' : 'flex flex-col items-start gap-3'}>
      <Button
        type="button"
        variant={isSignIn ? 'default' : 'outline'}
        className={fullWidth ? 'w-full' : undefined}
        onClick={handleClick}
        disabled={pending}
        aria-busy={pending}
      >
        {pending ? (
          <Loader2Icon className="animate-spin" aria-hidden="true" />
        ) : isSignIn ? (
          <GitHubBrandIcon aria-hidden="true" />
        ) : (
          <LogOutIcon aria-hidden="true" />
        )}
        <span>
          {pending
            ? (isSignIn ? t.admin.signingIn : t.admin.signingOut)
            : (label ?? (isSignIn ? t.admin.continueWithGithub : t.common.signOut))}
        </span>
      </Button>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {isSignIn ? t.admin.signInFailed : t.admin.signOutCompleteFailed}
        </p>
      )}
    </div>
  )
}
