'use client'

import { startTransition, useActionState, useId, useRef, useState, type FormEvent } from 'react'
import { unstable_rethrow } from 'next/navigation'
import { FileUpIcon, Loader2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useActionStateToast } from '@/hooks/useActionFeedback'
import { useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { MAX_MARKDOWN_UPLOAD_BYTES, type PostFileFormState } from '../files'
import type { PostVisibility } from '../model'

type ImportFormProps = {
  newPostId: string
  action: (state: PostFileFormState, input: FormData) => Promise<PostFileFormState>
}

export function ImportForm({ newPostId, action }: ImportFormProps) {
  const { t } = useI18n()
  const prefix = useId()
  const fileInput = useRef<HTMLInputElement>(null)
  const [sessionNewPostId] = useState(newPostId)
  const [visibility, setVisibility] = useState<PostVisibility>('public')
  const [state, submitAction, pending] = useActionState<PostFileFormState, FormData>(
    async (previous, input) => {
      try {
        return await action(previous, input)
      } catch (error) {
        unstable_rethrow(error)
        return { status: 'error', message: t.posts.importFallbackError }
      }
    },
    { status: 'idle' },
  )

  useActionStateToast(state)

  function dispatchSubmit(confirmReplace: boolean) {
    if (pending) return
    const input = new FormData()
    for (const file of fileInput.current?.files ?? []) input.append('file', file)
    input.set('newPostId', sessionNewPostId)
    input.set('visibility', visibility)
    if (confirmReplace) input.set('confirmReplace', 'true')
    startTransition(() => submitAction(input))
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    dispatchSubmit(false)
  }

  return (
    <form aria-label={t.posts.importTitle} method="post" encType="multipart/form-data" onSubmit={handleSubmit} className="space-y-4">
      <fieldset disabled={pending} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor={`${prefix}-file`}>{t.posts.importFileLabel}</Label>
          <Input
            ref={fileInput}
            id={`${prefix}-file`}
            name="file"
            type="file"
            accept=".md,text/markdown"
            required
            aria-describedby={`${prefix}-file-hint`}
            className="block text-sm"
          />
          <p id={`${prefix}-file-hint`} className="text-sm text-muted-foreground">
            {t.posts.importFileHint(MAX_MARKDOWN_UPLOAD_BYTES / 1024 / 1024)}
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor={`${prefix}-visibility`}>{t.posts.importVisibilityLabel}</Label>
          <Select value={visibility} onValueChange={v => setVisibility(v === 'private' ? 'private' : 'public')}>
            <SelectTrigger id={`${prefix}-visibility`} className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="public">{t.posts.visibilityPublic}</SelectItem>
              <SelectItem value="private">{t.posts.visibilityPrivate}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button type="submit" disabled={pending} aria-busy={pending}>
          {pending ? <Loader2Icon className="animate-spin" /> : <FileUpIcon />}
          {pending ? t.posts.importing : t.posts.importDraftBtn}
        </Button>
      </fieldset>

      {state.status === 'error' && (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">{state.message}</p>
          {state.confirmReplace && (
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() => dispatchSubmit(true)}
            >
              {t.posts.confirmReplaceImportBtn}
            </Button>
          )}
          {state.signInRequired && (
            <a
              href={routes.login}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm underline underline-offset-4"
            >
              {t.posts.signInNewTab}
            </a>
          )}
          {state.reviewPostId && (
            <div className="flex flex-wrap gap-4 text-sm">
              <a
                href={routes.admin.post(state.reviewPostId)}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4"
              >
                {t.posts.checkSavedDraftNewTab}
              </a>
              <a href={routes.admin.import} className="underline underline-offset-4">{t.posts.startNewImport}</a>
            </div>
          )}
        </div>
      )}
    </form>
  )
}
