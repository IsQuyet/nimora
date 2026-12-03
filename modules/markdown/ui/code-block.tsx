'use client'

import { useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { CheckIcon, CopyIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

type CodeBlockFrameProps = {
  language?: string
  title?: string
  /** 直接指定复制内容；省略时由调用方通过 `getCopyText` 读取。 */
  copyText?: string
  getCopyText?: () => string
  children: ReactNode
}

/** 全站代码块与 Mermaid 图表共用的统一语义卡片壳：顶栏展示语言、可选标题与一键复制按钮。 */
export function CodeBlockFrame({
  language,
  title,
  copyText,
  getCopyText,
  children,
}: CodeBlockFrameProps) {
  const [copied, setCopied] = useState(false)

  const cleanLanguage = language?.trim() || ''
  const cleanTitle = title?.trim() || ''

  async function handleCopy() {
    const code = copyText ?? getCopyText?.() ?? ''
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
    <div className="not-prose my-5 overflow-hidden rounded-lg bg-code text-code-foreground [&>pre]:my-0 [&>pre]:rounded-none">
      <div className="flex items-center justify-between gap-2 border-b border-code-foreground/10 px-4 py-1.5 text-xs text-code-foreground/70">
        <div className="flex min-w-0 items-center gap-2 font-mono select-none">
          <span className="shrink-0 lowercase">{cleanLanguage || 'code'}</span>
          {cleanTitle && (
            <>
              <span aria-hidden="true" className="text-code-foreground/30">
                /
              </span>
              <span className="truncate text-code-foreground/90">{cleanTitle}</span>
            </>
          )}
        </div>
        <button
          type="button"
          aria-label={copied ? 'Copied code' : 'Copy code'}
          onClick={() => void handleCopy()}
          className="inline-flex h-6 cursor-pointer items-center gap-1 rounded px-1.5 text-code-foreground/75 transition-colors hover:bg-code-foreground/10 hover:text-code-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-code-foreground/40"
        >
          {copied ? <CheckIcon className="size-3.5" /> : <CopyIcon className="size-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      {children}
    </div>
  )
}

type CodeBlockProps = ComponentPropsWithoutRef<'pre'> & {
  'data-language'?: string
  'data-title'?: string
}

/** 全站共用的代码块容器：保留原始 `<pre><code>` 结构不变，提供语义深色顶栏、围栏标题与一键复制按钮。 */
export function CodeBlock({
  className,
  children,
  'data-language': dataLanguage,
  'data-title': dataTitle,
  ...props
}: CodeBlockProps) {
  const preRef = useRef<HTMLPreElement>(null)

  return (
    <CodeBlockFrame
      language={dataLanguage}
      title={dataTitle}
      getCopyText={() => preRef.current?.querySelector('code')?.textContent ?? preRef.current?.textContent ?? ''}
    >
      <pre
        ref={preRef}
        data-language={dataLanguage}
        className={cn('overflow-x-auto px-4 py-3 font-mono text-sm leading-6', className)}
        {...props}
      >
        {children}
      </pre>
    </CodeBlockFrame>
  )
}
