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
  showDiffGutter?: boolean
  initialBodyMinHeight?: number
  initialScrollY?: number
  footerSlot?: ReactNode
  onExitInline: () => void
}

export function InlinePostLoader({
  postId,
  initialDraft,
  publishedAt,
  publishedContent,
  showDiffGutter = true,
  initialBodyMinHeight,
  initialScrollY,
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
        showDiffGutter={showDiffGutter}
        initialBodyMinHeight={initialBodyMinHeight}
        initialScrollY={initialScrollY}
        footerSlot={footerSlot}
        onExitInline={onExitInline}
      />
    </WritingSessionsProvider>
  )
}
