'use client'

import { useState } from 'react'
import { BellIcon, Loader2Icon, SaveIcon, SendIcon, Trash2Icon } from 'lucide-react'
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
  const { locale } = useI18n()
  const isZh = locale === 'zh'
  const [settings, setSettings] = useState<CommentWebhookSettingsView>(initial)
  const [enabled, setEnabled] = useState(initial.enabled)
  const [webhookUrl, setWebhookUrl] = useState('')
  const [busy, setBusy] = useState<'save' | 'test' | 'clear' | null>(null)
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
          message: isZh ? '新评论 Webhook 通知设置已保存。' : 'Comment webhook settings saved.',
        })
      } else {
        setFeedback({ status: 'error', message: result.message })
      }
    } finally {
      setBusy(null)
    }
  }

  async function handleClear() {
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
          message: isZh ? '已清除 Webhook 通知配置。' : 'Comment webhook configuration cleared.',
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
          <span>{isZh ? '新评论 Webhook 通知（可选）' : 'New Comment Webhook Notification (Optional)'}</span>
        </h2>
        <p className="text-sm text-muted-foreground">
          {isZh
            ? '留空时不发送任何外部请求；配置后，每当有新的待审（pending）评论入库，系统将以非阻塞方式异步推送 JSON 提醒（兼容 Slack / Discord / 飞书 / 自定义 Webhook），URL 密文入库不回显。'
            : 'Leave blank to disable outbound notifications. When configured, new pending comments trigger a non-blocking JSON webhook push (compatible with Slack / Discord / custom endpoints). URLs are encrypted at rest.'}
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
            {isZh ? '有新待审评论时发送 Webhook 通知' : 'Send webhook notification on new pending comments'}
          </Label>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="comment-webhook-url">
            {isZh ? 'Webhook URL（只进不出）' : 'Webhook URL (write-only)'}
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
              {isZh
                ? `当前已加密保存：${settings.webhookUrlMask}（留空保存将保留原地址）`
                : `Encrypted URL stored: ${settings.webhookUrlMask} (leave blank to keep existing)`}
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
              {isZh ? '发送测试通知' : 'Test webhook'}
            </Button>
            {settings.hasWebhookUrl && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy !== null}
                onClick={() => void handleClear()}
              >
                <Trash2Icon />
                {isZh ? '清除配置' : 'Clear'}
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
            {isZh ? '保存通知设置' : 'Save notification settings'}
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
    </section>
  )
}
