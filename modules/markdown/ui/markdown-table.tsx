import type { ComponentPropsWithoutRef } from 'react'
import { cn } from '@/lib/utils'

/** 宽表格外层包一层横向滚动容器，避免在窄屏下撑破阅读宽度。 */
export function MarkdownTable({ className, ...props }: ComponentPropsWithoutRef<'table'>) {
  return (
    <div className="markdown-table-wrap my-5 overflow-x-auto">
      <table className={cn(className)} {...props} />
    </div>
  )
}
