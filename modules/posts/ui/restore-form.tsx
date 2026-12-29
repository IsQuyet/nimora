'use client'

import { startTransition, useActionState, useState } from 'react'
import { Loader2Icon, RotateCcwIcon } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useActionStateToast } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import type { RollbackFormState } from '../history'

type RestoreFormProps = {
  action: (state: RollbackFormState) => Promise<RollbackFormState>
  disabled: boolean
  targetShortId: string
  droppedCount: number
}

/** 截断式版本回退表单：明确展示将被移除的较新版本数量，二次确认后执行。 */
export function RestoreForm({ action, disabled, targetShortId, droppedCount }: RestoreFormProps) {
  const { t } = useI18n()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [state, formAction, pending] = useActionState(action, { status: 'idle' })

  useActionStateToast(state)

  return (
    <div className="space-y-3">
      <Button
        type="button"
        variant="outline"
        disabled={disabled || pending}
        aria-busy={pending}
        onClick={() => setConfirmOpen(true)}
      >
        {pending ? <Loader2Icon className="animate-spin" /> : <RotateCcwIcon />}
        {pending ? t.posts.rollingBackBtn : t.posts.rollbackBtn}
      </Button>

      {state.status === 'error' && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
          {state.signInRequired && (
            <>
              {' '}
              <a
                href={routes.login}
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

      <AlertDialog
        open={confirmOpen}
        onOpenChange={open => {
          if (!open && !pending) setConfirmOpen(false)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.posts.rollbackConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>
              {t.posts.rollbackConfirmDesc(targetShortId, droppedCount)}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={event => {
                event.preventDefault()
                setConfirmOpen(false)
                startTransition(() => formAction())
              }}
            >
              {t.posts.rollbackBtn}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
