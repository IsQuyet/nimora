'use client'

import Link from 'next/link'
import { AnimatedBackground } from '@/components/motion/animated-background'
import { Badge } from '@/components/ui/badge'
import { formatDate, type Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import type { PublishedPostSummary } from '../model'

/** 公开博客文章列表：与首页 Recent writing 保持一致的滑动背景高亮与整卡点击体验。 */
export function BlogPostList({
  posts,
  locale,
}: {
  posts: PublishedPostSummary[]
  locale: Locale
}) {
  return (
    <ul aria-label="Posts" className="divide-y divide-border border-y">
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
        {posts.map(post => (
          <li key={post.id} data-id={post.id} className="group -mx-3 rounded-2xl">
            <div className="relative w-full rounded-2xl px-3 py-5 outline-offset-2 outline-ring has-[h2_a:focus-visible]:outline-2">
              <div className="canvas-grid gap-y-3">
                <div className="col-span-full flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-muted-foreground md:col-span-2 md:flex-col md:pt-0.5">
                  <time dateTime={post.publishedAt}>
                    {formatDate(post.publishedAt, locale)}
                  </time>
                  {post.category && (
                    <Badge asChild variant="outline" className="relative z-10 font-normal text-muted-foreground hover:bg-background hover:text-foreground">
                      <Link href={routes.searchWith(post.category, 'posts')}>
                        {post.category}
                      </Link>
                    </Badge>
                  )}
                </div>
                <div className="col-span-full space-y-2 md:col-span-8">
                  <h2 className="font-medium text-foreground">
                    <Link
                      href={routes.post(post.id)}
                      className="outline-none after:absolute after:inset-0 after:rounded-2xl after:content-['']"
                    >
                      {post.title}
                    </Link>
                  </h2>
                  {post.description && (
                    <p className="text-sm leading-relaxed text-muted-foreground">{post.description}</p>
                  )}
                  {post.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {post.tags.map(tag => (
                        <Badge
                          key={tag}
                          asChild
                          variant="secondary"
                          className="relative z-10 font-normal text-muted-foreground hover:bg-background hover:text-foreground"
                        >
                          <Link href={routes.searchWith(tag, 'posts')}>
                            #{tag}
                          </Link>
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                {post.coverImage && (
                  <div className="col-span-full overflow-hidden rounded-lg border border-border bg-muted md:col-span-2">
                    <img
                      src={post.coverImage}
                      alt=""
                      className="aspect-16/10 h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                    />
                  </div>
                )}
              </div>
            </div>
          </li>
        ))}
      </AnimatedBackground>
    </ul>
  )
}
