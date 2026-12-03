'use client'

import { useActionState } from 'react'
import { Loader2Icon, RotateCcwIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useActionStateToast } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import type { RestoreFormState } from '../history'
import { routes } from '@/lib/routes'

type RestoreFormProps = {
  action: (state: RestoreFormState) => Promise<RestoreFormState>
  disabled: boolean
}

export function RestoreForm({ action, disabled }: RestoreFormProps) {
  const { t } = useI18n()
  const [state, formAction, pending] = useActionState(action, { status: 'idle' })

  useActionStateToast(state)

  return (
    <form action={formAction} aria-label={t.posts.restoreFormLabel} className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {t.posts.restoreDesc}
      </p>
      <Button type="submit" disabled={disabled || pending} aria-busy={pending}>
        {pending ? <Loader2Icon className="animate-spin" /> : <RotateCcwIcon />}
        {pending ? t.posts.restoring : t.posts.restoreDraftBtn}
      </Button>
      {disabled && (
        <p className="text-sm text-muted-foreground">
          {t.posts.matchesCurrentDraft}
        </p>
      )}
      {state.status === 'error' && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
          {state.signInRequired && (
            <>
              {' '}
              <a
                href={routes.admin.login}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4"
              >
                {t.posts.signInNewTab}
              </a>
            </>
          )}
        </p>
      )}
    </form>
  )
}
