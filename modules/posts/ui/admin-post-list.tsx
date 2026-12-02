'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ExternalLinkIcon, HistoryIcon } from 'lucide-react'
import { AnimatedBackground } from '@/components/motion/animated-background'
import { formatDate, getMessages, type Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import type { PostSummary } from '../model'

/** 后台文章列表：整行点击进入编辑页并配滑动高亮，右侧“查看已发布”保留独立热区。 */
export function AdminPostList({
  posts,
  locale,
}: {
  posts: PostSummary[]
  locale: Locale
}) {
  const router = useRouter()
  const t = getMessages(locale)
  const statusLabels: Record<PostSummary['status'], string> = {
    draft: t.posts.statusDraft,
    published: t.posts.statusPublished,
    modified: t.posts.statusModified,
  }

  return (
    <ul aria-label={t.admin.posts} className="divide-y divide-border border-y">
      <AnimatedBackground
        enableHover
        fullWidth
        className="h-full w-full rounded-2xl bg-accent"
        transition={{
          type: 'spring',
          bounce: 0,
          duration: 0.2,
        }}
      >
        {posts.map(post => {
          const targetHref = routes.admin.post(post.id)
          return (
            <li key={post.id} data-id={post.id} className="-mx-3 rounded-2xl">
              <div
                onClick={event => {
                  if (!event.currentTarget.contains(event.target as Node)) return
                  if ((event.target as HTMLElement).closest('a, button')) return
                  router.push(targetHref)
                }}
                className="relative cursor-pointer select-none px-3 py-5 outline-offset-2 outline-ring has-[h2_a:focus-visible]:rounded-2xl has-[h2_a:focus-visible]:outline-2"
              >
                <div className="canvas-grid gap-y-2">
                  <div className="col-span-full space-y-1 md:col-span-8">
                    <h2 className="font-medium text-foreground">
                      <Link
                        href={targetHref}
                        className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
                      >
                        {post.title}
                      </Link>
                    </h2>
                    {post.description && (
                      <p className="text-sm text-muted-foreground">{post.description}</p>
                    )}
                    <p className="text-xs break-all text-muted-foreground">/blog/{post.id}</p>
                  </div>
                  <div className="col-span-full flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-muted-foreground md:col-span-4 md:flex-col md:items-end md:text-right">
                    <span className={post.status === 'published' ? undefined : 'text-foreground'}>
                      {statusLabels[post.status]}
                    </span>
                    <time dateTime={post.updatedAt}>
                      {t.posts.updatedAt(formatDate(post.updatedAt, locale))}
                    </time>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 md:justify-end">
                      <Link
                        href={routes.admin.postHistory(post.id)}
                        className="relative z-10 inline-flex items-center gap-1 underline underline-offset-4 transition-colors hover:text-foreground"
                      >
                        <HistoryIcon className="size-3.5" aria-hidden="true" />
                        <span>{t.posts.revisionHistory}</span>
                      </Link>
                      {post.status !== 'draft' && (
                        <Link
                          href={routes.post(post.id)}
                          className="relative z-10 inline-flex items-center gap-1 underline underline-offset-4 transition-colors hover:text-foreground"
                        >
                          <span>{t.posts.viewPublished}</span>
                          <ExternalLinkIcon className="size-3.5" aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </li>
          )
        })}
      </AnimatedBackground>
    </ul>
  )
}
