'use client'

import { useState } from 'react'
import { BellIcon, Loader2Icon, SaveIcon, SendIcon, Settings2Icon, Trash2Icon } from 'lucide-react'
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
import { Card } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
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
  const [dialogOpen, setDialogOpen] = useState(false)
  const [enabled, setEnabled] = useState(initial.enabled)
  const [webhookUrl, setWebhookUrl] = useState('')
  const [busy, setBusy] = useState<'save' | 'test' | 'clear' | null>(null)
  const [confirmClearOpen, setConfirmClearOpen] = useState(false)
  const { notify } = useActionFeedback()

  function setFeedback(next: FeedbackNotice | null) {
    if (next) notify(next)
  }

  useBeforeUnload(dialogOpen && (enabled !== settings.enabled || webhookUrl.trim().length > 0))

  function openDialog() {
    setEnabled(settings.enabled)
    setWebhookUrl('')
    setDialogOpen(true)
  }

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
        setDialogOpen(false)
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
        setDialogOpen(false)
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

  const statusSummary = !settings.hasWebhookUrl
    ? t.commentWebhook.statusUnconfigured
    : settings.enabled
      ? t.commentWebhook.statusEnabled(settings.webhookUrlMask)
      : t.commentWebhook.statusDisabled(settings.webhookUrlMask)

  return (
    <section
      aria-labelledby="comment-webhook-heading"
      className="space-y-4 border-t pt-8"
    >
      <div className="space-y-1">
        <h2 id="comment-webhook-heading" className="text-lg font-medium">
          {t.commentWebhook.heading}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t.commentWebhook.description}
        </p>
      </div>

      <Card className="gap-3 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 font-medium">
              <BellIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="truncate">{t.commentWebhook.heading}</span>
            </div>
            <p className="truncate text-xs text-muted-foreground">{statusSummary}</p>
          </div>

          <Button type="button" size="sm" variant="outline" onClick={openDialog}>
            <Settings2Icon />
            {t.commentWebhook.configureBtn}
          </Button>
        </div>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t.commentWebhook.dialogTitle}</DialogTitle>
          </DialogHeader>

          <div className="space-y-5 py-1 text-sm">
            <div className="flex items-center justify-between gap-4">
              <Label htmlFor="comment-webhook-enabled" className="cursor-pointer font-normal">
                {t.commentWebhook.enableLabel}
              </Label>
              <Switch
                id="comment-webhook-enabled"
                checked={enabled}
                onCheckedChange={checked => {
                  setEnabled(checked)
                  setFeedback(null)
                }}
              />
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

            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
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
          </div>
        </DialogContent>
      </Dialog>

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
