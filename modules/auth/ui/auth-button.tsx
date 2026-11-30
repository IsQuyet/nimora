'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2Icon, LogOutIcon } from 'lucide-react'
import { GitHubBrandIcon } from '@/components/icons/brand-icons'
import { authClient } from '../client'
import { signOut } from './sign-out'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { routes } from '@/lib/routes'

type AuthButtonProps = {
  action: 'sign-in' | 'sign-out'
  callbackURL?: string
  errorCallbackURL?: string
  label?: string
}

export function AuthButton({
  action,
  callbackURL = routes.admin.home,
  errorCallbackURL = routes.admin.login,
  label,
}: AuthButtonProps) {
  const router = useRouter()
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
        } else if (result.data && 'redirect' in result.data && result.data.redirect) {
          navigating = true
        }
      } else {
        if (!(await signOut())) {
          setError(true)
          return
        }
        router.replace(routes.admin.login)
        router.refresh()
      }
    } catch {
      setError(true)
    } finally {
      if (!navigating) setPending(false)
    }
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <MagneticButton type="button" onClick={handleClick} disabled={pending} aria-busy={pending}>
        {pending ? (
          <Loader2Icon className="animate-spin" aria-hidden="true" />
        ) : isSignIn ? (
          <GitHubBrandIcon aria-hidden="true" />
        ) : (
          <LogOutIcon aria-hidden="true" />
        )}
        <span>
          {pending
            ? (isSignIn ? 'Signing in…' : 'Signing out…')
            : (label ?? (isSignIn ? 'Continue with GitHub' : 'Sign out'))}
        </span>
      </MagneticButton>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {isSignIn
            ? 'GitHub sign-in could not be completed. Please try signing in again.'
            : 'Could not complete sign-out. Please try again.'}
        </p>
      )}
    </div>
  )
}
