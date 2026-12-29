'use client'

import { PostEditor, type PostEditorProps } from './post-editor'
import { WritingSessionsProvider } from './writing-sessions'

export { warmShikiCodeBlocks as warmInlineEditorCodeBlocks } from '@/modules/markdown/ui/tiptap-shiki-code-block'

export function InlinePostLoader(props: Omit<PostEditorProps, 'surface'>) {
  return (
    <WritingSessionsProvider>
      <PostEditor {...props} surface="inline" />
    </WritingSessionsProvider>
  )
}
