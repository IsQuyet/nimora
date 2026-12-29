import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '@/lib/utils'

/** 宽表格外层包一层横向滚动容器，与 Tiptap TableKit 的 `.tableWrapper` 共用同一结构与样式。 */
export function MarkdownTable({ className, ...props }: ComponentPropsWithoutRef<'table'>) {
  return (
    <div className="tableWrapper">
      <table className={cn(className)} {...props} />
    </div>
  )
}
