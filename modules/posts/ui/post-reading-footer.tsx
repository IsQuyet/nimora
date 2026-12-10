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
 * 2. 与博客列表排序严格一致的「较新一篇 / 较早一篇」相邻翻页导航。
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
            className="mb-3 text-xs font-medium tracking-wide text-muted-foreground"
          >
            {messages.blog.connectionsTitle}
          </h2>
          <ul className="divide-y divide-border/50">
            {connections.map(connection => (
              <li key={connection.id}>
                <Link
                  href={routes.post(connection.id)}
                  className="group -mx-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-lg px-2 py-2.5 transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  <span className="min-w-0 text-sm font-medium text-foreground transition-colors group-hover:text-primary">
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
          className="border-t border-border/60 pt-8"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {newer ? (
              <Link
                href={routes.post(newer.id)}
                className="group flex flex-col items-start gap-1.5 rounded-xl border border-border/60 px-4 py-3.5 transition-colors hover:border-border hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ArrowLeftIcon className="size-3.5 transition-transform group-hover:-translate-x-0.5" aria-hidden="true" />
                  {messages.blog.newerPost}
                </span>
                <span className="line-clamp-2 text-sm font-medium text-foreground transition-colors group-hover:text-primary">
                  {newer.title}
                </span>
                <time dateTime={newer.publishedAt} className="text-xs text-muted-foreground tabular-nums">
                  {formatDate(newer.publishedAt, locale)}
                </time>
              </Link>
            ) : (
              <div className="hidden sm:block" aria-hidden="true" />
            )}

            {older && (
              <Link
                href={routes.post(older.id)}
                className="group flex flex-col items-start gap-1.5 rounded-xl border border-border/60 px-4 py-3.5 transition-colors hover:border-border hover:bg-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring sm:items-end sm:text-right"
              >
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  {messages.blog.olderPost}
                  <ArrowRightIcon className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
                <span className="line-clamp-2 text-sm font-medium text-foreground transition-colors group-hover:text-primary">
                  {older.title}
                </span>
                <time dateTime={older.publishedAt} className="text-xs text-muted-foreground tabular-nums">
                  {formatDate(older.publishedAt, locale)}
                </time>
              </Link>
            )}
          </div>
        </nav>
      )}
    </footer>
  )
}
