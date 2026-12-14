'use client'

import { memo, type ComponentPropsWithoutRef } from 'react'
import type { Route } from 'next'
import Link from 'next/link'
import Markdown, { defaultUrlTransform, MarkdownHooks, type Components } from 'react-markdown'
import { useI18n } from '@/lib/i18n'
import { MEDIA_PATH_PREFIX } from '@/lib/routes'
import { markdownRenderOptions } from '@/modules/markdown/render-options'
import { markdownRehypeOptions, markdownRemarkPlugins } from '@/modules/markdown/syntax'
import { CodeBlock } from '@/modules/markdown/ui/code-block'
import { MarkdownTable } from '@/modules/markdown/ui/markdown-table'
import { MarkdownProse } from '@/modules/markdown/ui/prose'

/** 仅允许渲染站内 /media/<id> 图片，防止不可信外链图片在浏览器端静默发起请求泄漏上下文。 */
export function isSafeLocalMediaUrl(src?: string): src is string {
  if (!src) return false
  if (!src.startsWith(MEDIA_PATH_PREFIX) || src.startsWith('//')) return false
  const rest = src.slice(MEDIA_PATH_PREFIX.length)
  return /^[0-9a-zA-Z_-]+$/.test(rest)
}

function AgentMarkdownImage({ src, alt }: ComponentPropsWithoutRef<'img'>) {
  const { t } = useI18n()
  const source = typeof src === 'string' ? src : undefined
  if (isSafeLocalMediaUrl(source)) {
    return (
      <span className="not-prose my-2 flex w-fit flex-col gap-1">
        <a href={source} target="_blank" rel="noopener noreferrer" className="block w-fit">
          { }
          <img
            src={source}
            alt={alt ?? ''}
            className="max-h-72 rounded-lg border bg-muted/20 object-contain"
          />
        </a>
        {alt && <span className="text-xs text-muted-foreground">{alt}</span>}
      </span>
    )
  }

  return (
    <span className="inline-block rounded border bg-muted/50 px-2 py-0.5 text-xs text-muted-foreground">
      {t.agent.externalImageBlocked(alt)}
    </span>
  )
}

const SAFE_INTERNAL_SITE_PREFIXES = ['/blog', '/gallery', '/search'] as const

/** 判断 Markdown 链接是否为可安全走 Next.js 站内公开路由导航的相对路径（防御反斜杠、控制字符与路径穿越）。 */
export function isSafeInternalSiteHref(href?: string): href is string {
  if (!href) return false
  if (/[\u0000-\u001f\u007f\\]/.test(href)) return false
  if (!href.startsWith('/') || href.startsWith('//')) return false
  try {
    const parsed = new URL(href, 'https://nimora.invalid')
    if (parsed.origin !== 'https://nimora.invalid') return false
    const pathname = parsed.pathname
    if (pathname === '/') return true
    return SAFE_INTERNAL_SITE_PREFIXES.some(
      prefix => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )
  } catch {
    return false
  }
}

function isSafeExternalHttpHref(href?: string): href is string {
  if (!href || /[\u0000-\u001f\u007f]/.test(href)) return false
  if (!/^https?:\/\//i.test(href)) return false
  try {
    const parsed = new URL(href)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function AgentMarkdownLink({ href, children, ...props }: ComponentPropsWithoutRef<'a'>) {
  if (isSafeInternalSiteHref(href)) {
    return (
      <Link href={href as Route} {...props}>
        {children}
      </Link>
    )
  }
  if (isSafeExternalHttpHref(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
        {children}
      </a>
    )
  }
  return <span>{children}</span>
}

const syncComponents: Components = {
  pre: CodeBlock,
  table: MarkdownTable,
  img: AgentMarkdownImage,
  a: AgentMarkdownLink,
}

const highlightedComponents: Components = {
  ...markdownRenderOptions.components,
  img: AgentMarkdownImage,
  a: AgentMarkdownLink,
}

function SyncAgentMarkdown({ source }: { source: string }) {
  return (
    <Markdown
      remarkPlugins={markdownRemarkPlugins}
      remarkRehypeOptions={markdownRehypeOptions}
      skipHtml
      urlTransform={defaultUrlTransform}
      components={syncComponents}
    >
      {source}
    </Markdown>
  )
}

/**
 * 面向聊天流的 Markdown 渲染器：
 * - 流式吐字期间走同步轻量解析，避免高频刷新导致 Shiki 重跑闪烁；
 * - 消息完成后自动升级为全站统一的 Shiki 语法高亮，且仅渲染站内 /media/ 图片。
 */
export const AgentMarkdown = memo(function AgentMarkdown({
  source,
  streaming = false,
}: {
  source: string
  streaming?: boolean
}) {
  return (
    <MarkdownProse className="prose-sm min-w-0 max-w-none break-words">
      {streaming ? (
        <SyncAgentMarkdown source={source} />
      ) : (
        <MarkdownHooks
          {...markdownRenderOptions}
          components={highlightedComponents}
          fallback={<SyncAgentMarkdown source={source} />}
        >
          {source}
        </MarkdownHooks>
      )}
    </MarkdownProse>
  )
})
