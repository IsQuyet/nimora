import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import './prose.css'

type MarkdownProseProps = {
  children: ReactNode
  as?: 'div' | 'main'
  className?: string
}

/** 全站预览、公开阅读与 Tiptap 所见即所得编辑器共用的 `.prose` 排版类，保证标题比例与字重完全一致。 */
export const MARKDOWN_PROSE_CLASS =
  'prose dark:prose-invert max-w-none prose-h1:text-2xl prose-h1:font-medium prose-h1:tracking-tight prose-h2:mt-10 prose-h2:scroll-m-20 prose-h2:text-xl prose-h2:font-medium prose-h2:tracking-tight prose-h3:text-lg prose-h3:font-medium prose-h4:text-base prose-h4:font-medium prose-h5:text-base prose-h5:font-medium prose-h6:text-base prose-h6:font-medium prose-strong:font-medium'

export function MarkdownProse({
  children,
  as: Tag = 'div',
  className,
}: MarkdownProseProps) {
  return (
    <Tag className={cn(MARKDOWN_PROSE_CLASS, className)}>
      {children}
    </Tag>
  )
}
