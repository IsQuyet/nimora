'use client'

import { memo, type ComponentPropsWithoutRef } from 'react'
import Markdown, { defaultUrlTransform, type Components } from 'react-markdown'
import { MEDIA_PATH_PREFIX } from '@/lib/routes'
import { markdownRemarkPlugins } from '@/modules/markdown/syntax'
import { MarkdownProse } from '@/modules/markdown/ui/prose'

/** 仅允许渲染站内 /media/<id> 图片，防止不可信外链图片在浏览器端静默发起请求泄漏上下文。 */
export function isSafeLocalMediaUrl(src?: string): src is string {
  if (!src) return false
  if (!src.startsWith(MEDIA_PATH_PREFIX) || src.startsWith('//')) return false
  const rest = src.slice(MEDIA_PATH_PREFIX.length)
  return /^[0-9a-zA-Z_-]+$/.test(rest)
}

function AgentMarkdownImage({ src, alt }: ComponentPropsWithoutRef<'img'>) {
  const source = typeof src === 'string' ? src : undefined
  if (isSafeLocalMediaUrl(source)) {
    return (
      <span className="not-prose my-2 flex w-fit flex-col gap-1">
        <a href={source} target="_blank" rel="noopener noreferrer" className="block w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element */}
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
      External image blocked{alt ? `: ${alt}` : ''}
    </span>
  )
}

function AgentMarkdownLink({ href, children, ...props }: ComponentPropsWithoutRef<'a'>) {
  const external = Boolean(href && /^https?:\/\//i.test(href))
  return (
    <a
      href={href}
      target={external ? '_blank' : undefined}
      rel={external ? 'noopener noreferrer' : undefined}
      {...props}
    >
      {children}
    </a>
  )
}

const components: Components = {
  img: AgentMarkdownImage,
  a: AgentMarkdownLink,
}

/** 面向聊天流的同步安全 Markdown 渲染器，支持 GFM 与站内图片直接预览。 */
export const AgentMarkdown = memo(function AgentMarkdown({ source }: { source: string }) {
  return (
    <MarkdownProse className="prose-sm max-w-none">
      <Markdown
        remarkPlugins={markdownRemarkPlugins}
        skipHtml
        urlTransform={defaultUrlTransform}
        components={components}
      >
        {source}
      </Markdown>
    </MarkdownProse>
  )
})
