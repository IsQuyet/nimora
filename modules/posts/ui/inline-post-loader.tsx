'use client'

import { PostEditor, type PostEditorProps } from './post-editor'

export { warmShikiCodeBlocks as warmInlineEditorCodeBlocks } from '@/modules/markdown/ui/tiptap-shiki-code-block'

export function InlinePostLoader(props: Omit<PostEditorProps, 'surface'>) {
  return <PostEditor {...props} surface="inline" />
}
