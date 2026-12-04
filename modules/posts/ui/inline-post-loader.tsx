'use client'

import type { ReactNode } from 'react'
import type { MermaidSvgMap } from '@/modules/markdown/mermaid-static'
import { warmShikiCodeBlocks } from '@/modules/markdown/ui/tiptap-shiki-code-block'
import type { DraftPost, PostContent } from '../model'
import { PostEditor } from './post-editor'
import { WritingSessionsProvider } from './writing-sessions'

export { warmShikiCodeBlocks as warmInlineEditorCodeBlocks }

export type InlinePostLoaderProps = {
  postId: string
  initialDraft: DraftPost | null
  initialMermaidSvgs?: MermaidSvgMap
  publishedAt: string
  publishedContent: PostContent
  showDiffGutter?: boolean
  initialBodyMinHeight?: number
  initialScrollY?: number
  footerSlot?: ReactNode
  onEditorReady?: () => void
  onExitInline: () => void
}

export function InlinePostLoader({
  postId,
  initialDraft,
  initialMermaidSvgs,
  publishedAt,
  publishedContent,
  showDiffGutter = true,
  initialBodyMinHeight,
  initialScrollY,
  footerSlot,
  onEditorReady,
  onExitInline,
}: InlinePostLoaderProps) {
  return (
    <WritingSessionsProvider>
      <PostEditor
        key={`inline:${postId}`}
        postId={postId}
        initial={initialDraft}
        initialMermaidSvgs={initialMermaidSvgs}
        surface="inline"
        publishedAt={publishedAt}
        publishedContent={publishedContent}
        showDiffGutter={showDiffGutter}
        initialBodyMinHeight={initialBodyMinHeight}
        initialScrollY={initialScrollY}
        footerSlot={footerSlot}
        onEditorReady={onEditorReady}
        onExitInline={onExitInline}
      />
    </WritingSessionsProvider>
  )
}
