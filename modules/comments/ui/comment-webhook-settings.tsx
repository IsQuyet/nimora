'use client'

import { useState } from 'react'
import { BellIcon, Loader2Icon, SaveIcon, SendIcon, Trash2Icon } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useActionFeedback, type FeedbackNotice } from '@/hooks/useActionFeedback'
import { useBeforeUnload } from '@/hooks/useBeforeUnload'
import { useI18n } from '@/lib/i18n'
import type { CommentWebhookSettingsView } from '../model'
import { saveCommentWebhookSettingsAction, testCommentWebhookAction } from '../server/actions/webhook'

export function CommentWebhookSettings({
  initial,
}: {
  initial: CommentWebhookSettingsView
}) {
  const { t } = useI18n()
  const [settings, setSettings] = useState<CommentWebhookSettingsView>(initial)
  const [enabled, setEnabled] = useState(initial.enabled)
  const [webhookUrl, setWebhookUrl] = useState('')
  const [busy, setBusy] = useState<'save' | 'test' | 'clear' | null>(null)
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const { feedback, notify, clear } = useActionFeedback()

  function setFeedback(next: FeedbackNotice | null) {
    if (next) {
      notify(next)
    } else {
      clear()
    }
  }

  useBeforeUnload(enabled !== settings.enabled || webhookUrl.trim().length > 0)

  async function handleSave() {
    setBusy('save')
    setFeedback(null)
    try {
      const result = await saveCommentWebhookSettingsAction({
        enabled,
        webhookUrl: webhookUrl.trim() || undefined,
      })
      if (result.status === 'success') {
        setSettings(result.settings)
        setEnabled(result.settings.enabled)
        setWebhookUrl('')
        setFeedback({
          status: 'success',
          message: t.commentWebhook.savedFeedback,
        })
      } else {
        setFeedback({ status: 'error', message: result.message })
      }
    } finally {
      setBusy(null)
    }
  }

  async function handleClear() {
    setConfirmClearOpen(false)
    setBusy('clear')
    setFeedback(null)
    try {
      const result = await saveCommentWebhookSettingsAction({
        enabled: false,
        clearWebhookUrl: true,
      })
      if (result.status === 'success') {
        setSettings(result.settings)
        setEnabled(false)
        setWebhookUrl('')
        setFeedback({
          status: 'success',
          message: t.commentWebhook.clearedFeedback,
        })
      } else {
        setFeedback({ status: 'error', message: result.message })
      }
    } finally {
      setBusy(null)
    }
  }

  async function handleTest() {
    setBusy('test')
    setFeedback(null)
    try {
      const result = await testCommentWebhookAction({
        webhookUrl: webhookUrl.trim() || undefined,
      })
      setFeedback({ status: result.ok ? 'success' : 'error', message: result.message })
    } finally {
      setBusy(null)
    }
  }

  return (
    <section
      aria-labelledby="comment-webhook-heading"
      className="mt-10 space-y-4 border-t pt-8"
    >
      <div className="space-y-1">
        <h2 id="comment-webhook-heading" className="flex items-center gap-2 text-lg font-medium">
          <BellIcon className="size-4 text-muted-foreground" aria-hidden="true" />
          <span>{t.commentWebhook.heading}</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          {t.commentWebhook.description}
        </p>
      </div>

      <div className="space-y-4 rounded-2xl border p-5">
        <div className="flex items-center gap-2.5">
          <Switch
            id="comment-webhook-enabled"
            checked={enabled}
            onCheckedChange={checked => {
              setEnabled(checked)
              setFeedback(null)
            }}
          />
          <Label htmlFor="comment-webhook-enabled" className="cursor-pointer font-normal">
            {t.commentWebhook.enableLabel}
          </Label>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="comment-webhook-url">
            {t.commentWebhook.urlLabel}
          </Label>
          <Input
            id="comment-webhook-url"
            type="url"
            placeholder={
              settings.hasWebhookUrl
                ? settings.webhookUrlMask
                : 'https://hooks.example.com/services/...'
            }
            value={webhookUrl}
            onChange={event => {
              setWebhookUrl(event.target.value)
              setFeedback(null)
            }}
          />
          {settings.hasWebhookUrl && (
            <p className="text-xs text-muted-foreground">
              {t.commentWebhook.storedMaskHint(settings.webhookUrlMask)}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy !== null || (!webhookUrl.trim() && !settings.hasWebhookUrl)}
              onClick={() => void handleTest()}
            >
              {busy === 'test' ? <Loader2Icon className="animate-spin" /> : <SendIcon />}
              {t.commentWebhook.testBtn}
            </Button>
            {settings.hasWebhookUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy !== null}
                onClick={() => setConfirmClearOpen(true)}
              >
                <Trash2Icon />
                {t.commentWebhook.clearBtn}
              </Button>
            )}
          </div>
          <Button
            type="button"
            size="sm"
            disabled={busy !== null || !settings.encryptionReady}
            onClick={() => void handleSave()}
          >
            {busy === 'save' ? <Loader2Icon className="animate-spin" /> : <SaveIcon />}
            {t.commentWebhook.saveBtn}
          </Button>
        </div>

        {feedback && (
          <p
            role={feedback.status === 'error' ? 'alert' : 'status'}
            className={feedback.status === 'error' ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}
          >
            {feedback.message}
          </p>
        )}
      </div>

      <AlertDialog open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t.commentWebhook.clearConfirmTitle}</AlertDialogTitle>
            <AlertDialogDescription>{t.commentWebhook.clearConfirmDesc}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t.common.cancel}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void handleClear()}>
              {t.commentWebhook.clearConfirmAction}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  )
}
