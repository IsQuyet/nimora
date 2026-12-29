'use client'

import { useRef, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react'
import { CheckIcon, CopyIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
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
      <div contentEditable={false} className="flex items-center justify-between gap-2 border-b border-code-foreground/10 px-4 py-1.5 text-xs text-code-foreground/70">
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
        <Button
          type="button"
          variant="quiet"
          size="sm"
          aria-label={copied ? 'Copied code' : 'Copy code'}
          onClick={() => void handleCopy()}
          className="h-7 gap-1 px-2 text-xs text-code-foreground/75 hover:bg-code-foreground/10 hover:text-code-foreground [&_svg:not([class*='size-'])]:size-3.5"
        >
          {copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </Button>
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
