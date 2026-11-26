'use client'

import { useRef, useState, type ComponentPropsWithoutRef } from 'react'
import { CheckIcon, CopyIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

/** 全站共用的代码块容器：保留原始 `<pre><code>` 结构不变，在右上角叠加一键复制按钮。 */
export function CodeBlock({ className, children, ...props }: ComponentPropsWithoutRef<'pre'>) {
  const preRef = useRef<HTMLPreElement>(null)
  const [copied, setCopied] = useState(false)

  async function handleCopy() {
    const code = preRef.current?.querySelector('code')?.textContent ?? preRef.current?.textContent ?? ''
    if (!code || !navigator.clipboard?.writeText) return
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      // 忽略剪贴板权限拒绝，保持界面静默。
    }
  }

  return (
    <div className="group relative my-5 [&>pre]:my-0">
      <pre ref={preRef} className={cn('pr-12', className)} {...props}>
        {children}
      </pre>
      <button
        type="button"
        aria-label={copied ? 'Copied code' : 'Copy code'}
        onClick={() => void handleCopy()}
        className="absolute top-2.5 right-2.5 inline-flex size-7 items-center justify-center rounded-md border border-border/40 bg-background/85 text-foreground opacity-80 backdrop-blur-xs transition-opacity hover:opacity-100 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
      >
        {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
      </button>
    </div>
  )
}
