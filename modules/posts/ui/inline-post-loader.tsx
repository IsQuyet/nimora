'use client'

import type { DraftPost, PostContent } from '../model'
import { PostEditor } from './post-editor'
import { WritingSessionsProvider } from './writing-sessions'

export type InlinePostLoaderProps = {
  postId: string
  initialDraft: DraftPost | null
  publishedAt: string
  publishedContent: PostContent
  onExitInline: () => void
}

export function InlinePostLoader({
  postId,
  initialDraft,
  publishedAt,
  publishedContent,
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
        onExitInline={onExitInline}
      />
    </WritingSessionsProvider>
  )
}
