import Link from 'next/link'
import {
  ArrowDownLeftIcon,
  ArrowLeftIcon,
  ArrowLeftRightIcon,
  ArrowRightIcon,
  ArrowUpRightIcon,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { formatDate, getMessages, type Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import type { PostLinkRelation, PublishedPostReadingFooter } from '../model'

type PostReadingFooterProps = {
  footer: PublishedPostReadingFooter
  locale: Locale
}

function RelationIndicator({
  relation,
  labels,
}: {
  relation: PostLinkRelation
  labels: Record<PostLinkRelation, string>
}) {
  if (relation === 'mutual') {
    return (
      <Badge variant="secondary" className="gap-1 font-normal text-foreground">
        <ArrowLeftRightIcon className="size-3 text-muted-foreground" aria-hidden="true" />
        {labels.mutual}
      </Badge>
    )
  }
  if (relation === 'outgoing') {
    return (
      <Badge variant="outline" className="gap-1 font-normal text-muted-foreground">
        <ArrowUpRightIcon className="size-3" aria-hidden="true" />
        {labels.outgoing}
      </Badge>
    )
  }
  return (
    <Badge variant="outline" className="gap-1 font-normal text-muted-foreground">
      <ArrowDownLeftIcon className="size-3" aria-hidden="true" />
      {labels.incoming}
    </Badge>
  )
}

/**
 * 文章阅读页文末双区块（纯服务端渲染、零客户端 JS）：
 * 1. 基于站内链接图谱自动生成的「站内关联」（相互提及 / 文中提及 / 提及本文，无关联时自动隐藏）；
 * 2. 与博客列表排序严格一致的「较新一篇 / 较早一篇」全端左右对称翻页导航（边界一侧展示淡雅占位）。
 * 交互样式与首页 Recent writing、博客列表保持完全一致：纯中性文字 + 柔和 bg-accent 悬停底色。
 */
export function PostReadingFooter({ footer, locale }: PostReadingFooterProps) {
  const { connections, newer, older } = footer
  if (connections.length === 0 && !newer && !older) {
    return null
  }

  const messages = getMessages(locale)
  const relationLabels: Record<PostLinkRelation, string> = {
    mutual: messages.blog.connectionMutual,
    outgoing: messages.blog.connectionOutgoing,
    incoming: messages.blog.connectionIncoming,
  }

  return (
    <footer className="mt-14 space-y-10">
      {connections.length > 0 && (
        <section
          aria-labelledby="post-connections-heading"
          className="border-t border-border/60 pt-8"
        >
          <h2
            id="post-connections-heading"
            className="mb-3 text-sm font-medium text-muted-foreground"
          >
            {messages.blog.connectionsTitle}
          </h2>
          <ul className="divide-y divide-border/50">
            {connections.map(connection => (
              <li key={connection.id}>
                <Link
                  href={routes.post(connection.id)}
                  className="group -mx-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-xl px-3 py-2.5 outline-offset-2 outline-ring transition-colors duration-150 hover:bg-accent focus-visible:outline-2"
                >
                  <span className="min-w-0 text-sm font-medium text-foreground">
                    {connection.title}
                  </span>
                  <span className="flex shrink-0 items-center gap-2.5">
                    <RelationIndicator relation={connection.relation} labels={relationLabels} />
                    <time
                      dateTime={connection.publishedAt}
                      className="text-xs text-muted-foreground tabular-nums"
                    >
                      {formatDate(connection.publishedAt, locale)}
                    </time>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(newer || older) && (
        <nav
          aria-label={messages.blog.postNavigationLabel}
          className="border-t border-border/60 pt-6"
        >
          <div className="-mx-3 grid grid-cols-2 gap-1 sm:gap-2">
            {newer ? (
              <Link
                href={routes.post(newer.id)}
                className="group flex min-w-0 flex-col items-start gap-1 rounded-xl px-3 py-3 outline-offset-2 outline-ring transition-colors duration-150 hover:bg-accent focus-visible:outline-2"
              >
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors duration-150 group-hover:text-foreground">
                  <ArrowLeftIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  {messages.blog.newerPost}
                </span>
                <span className="line-clamp-2 text-sm font-medium text-foreground">
                  {newer.title}
                </span>
                <time dateTime={newer.publishedAt} className="text-xs text-muted-foreground tabular-nums">
                  {formatDate(newer.publishedAt, locale)}
                </time>
              </Link>
            ) : (
              <div
                aria-disabled="true"
                className="flex min-w-0 select-none flex-col items-start gap-1 rounded-xl px-3 py-3 text-muted-foreground/60"
              >
                <span className="inline-flex items-center gap-1 text-xs">
                  <ArrowLeftIcon className="size-3.5 shrink-0" aria-hidden="true" />
                  {messages.blog.newerPost}
                </span>
                <span className="text-sm">{messages.blog.noNewerPost}</span>
              </div>
            )}

            {older ? (
              <Link
                href={routes.post(older.id)}
                className="group flex min-w-0 flex-col items-end gap-1 rounded-xl px-3 py-3 text-right outline-offset-2 outline-ring transition-colors duration-150 hover:bg-accent focus-visible:outline-2"
              >
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors duration-150 group-hover:text-foreground">
                  {messages.blog.olderPost}
                  <ArrowRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
                </span>
                <span className="line-clamp-2 text-sm font-medium text-foreground">
                  {older.title}
                </span>
                <time dateTime={older.publishedAt} className="text-xs text-muted-foreground tabular-nums">
                  {formatDate(older.publishedAt, locale)}
                </time>
              </Link>
            ) : (
              <div
                aria-disabled="true"
                className="flex min-w-0 select-none flex-col items-end gap-1 rounded-xl px-3 py-3 text-right text-muted-foreground/60"
              >
                <span className="inline-flex items-center gap-1 text-xs">
                  {messages.blog.olderPost}
                  <ArrowRightIcon className="size-3.5 shrink-0" aria-hidden="true" />
                </span>
                <span className="text-sm">{messages.blog.noOlderPost}</span>
              </div>
            )}
          </div>
        </nav>
      )}
    </footer>
  )
}
