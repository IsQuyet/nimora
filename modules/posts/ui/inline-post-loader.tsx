'use client'

import type { ReactNode } from 'react'
import type { DraftPost, PostContent } from '../model'
import { PostEditor } from './post-editor'
import { WritingSessionsProvider } from './writing-sessions'

export type InlinePostLoaderProps = {
  postId: string
  initialDraft: DraftPost | null
  publishedAt: string
  publishedContent: PostContent
  footerSlot?: ReactNode
  onExitInline: () => void
}

export function InlinePostLoader({
  postId,
  initialDraft,
  publishedAt,
  publishedContent,
  footerSlot,
  onExitInline,
}: InlinePostLoaderProps) {
  return (
    <WritingSessionsProvider>
      <PostEditor
        key={`inline:${postId}`}
        postId={postId}
        initial={initialDraft}
        surface="inline"
        publishedAt={publishedAt}
        publishedContent={publishedContent}
        footerSlot={footerSlot}
        onExitInline={onExitInline}
      />
    </WritingSessionsProvider>
  )
}
