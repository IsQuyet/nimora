'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import type { DraftPost } from '../model'
import { readDraftAction } from '../server/actions/writing'
import { PostEditor } from './post-editor'
import { WritingSessionsProvider } from './writing-sessions'

type InlinePostLoaderProps = {
  postId: string
  publishedAt: string
  onExitInline: () => void
}

function InlineDraftBootstrap({ postId, publishedAt, onExitInline }: InlinePostLoaderProps) {
  const { t } = useI18n()
  const [state, setState] = useState<
    | { status: 'loading' }
    | { status: 'error'; message: string }
    | { status: 'ready'; draft: DraftPost | null }
  >({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const result = await readDraftAction(postId)
        if (cancelled) return
        if (result.status === 'success') {
          setState({ status: 'ready', draft: result.value })
          return
        }
        setState({ status: 'error', message: result.message })
      } catch {
        if (!cancelled) {
          setState({ status: 'error', message: t.common.tryAgain })
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [postId, t.common.tryAgain])

  if (state.status === 'loading') {
    return (
      <p role="status" className="py-12 text-sm text-muted-foreground">
        {t.editor.loadingInlineEditor}
      </p>
    )
  }

  if (state.status === 'error') {
    return (
      <div role="alert" className="max-w-160 space-y-4 rounded-xl border border-destructive/40 bg-destructive/5 p-5 text-sm">
        <p className="text-destructive">{state.message}</p>
        <Button type="button" variant="outline" size="sm" onClick={onExitInline}>
          {t.editor.exitInline}
        </Button>
      </div>
    )
  }

  return (
    <PostEditor
      key={`inline:${postId}`}
      postId={postId}
      initial={state.draft}
      surface="inline"
      publishedAt={publishedAt}
      onExitInline={onExitInline}
    />
  )
}

export function InlinePostLoader(props: InlinePostLoaderProps) {
  return (
    <WritingSessionsProvider>
      <InlineDraftBootstrap {...props} />
    </WritingSessionsProvider>
  )
}
