'use client'

import type { Route } from 'next'
import Link from 'next/link'
import { ArrowRightIcon, ArrowUpRightIcon, BotIcon, FilesIcon, HardDriveIcon, ImageIcon } from 'lucide-react'
import { AnimatedBackground } from '@/components/motion/animated-background'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { formatDate, useI18n, type Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'

export type OverviewSummaryCard = {
  id: 'posts' | 'media' | 'storage' | 'agent'
  href: string
  label: string
  value: string
  detail: string
  largeValue?: boolean
}

export type OverviewRecentPost = {
  id: string
  title: string
  updatedAt: string
}

export type OverviewRecentRun = {
  id: number
  model: string
  stepCount: number
  totalTokens: number
}

function OverviewCardIcon({ id }: { id: OverviewSummaryCard['id'] }) {
  switch (id) {
    case 'posts':
      return <FilesIcon className="size-4 shrink-0" aria-hidden="true" />
    case 'media':
      return <ImageIcon className="size-4 shrink-0" aria-hidden="true" />
    case 'storage':
      return <HardDriveIcon className="size-4 shrink-0" aria-hidden="true" />
    case 'agent':
      return <BotIcon className="size-4 shrink-0" aria-hidden="true" />
  }
}

/** 后台概览统计卡片网格与近期动态列表，对齐首页滑动高亮与整卡点击体验。 */
export function AdminOverviewPanels({
  cards,
  recentPosts,
  recentRuns,
  locale,
}: {
  cards: OverviewSummaryCard[]
  recentPosts: OverviewRecentPost[]
  recentRuns: OverviewRecentRun[]
  locale: Locale
}) {
  const { t: allMessages } = useI18n()
  const t = allMessages.admin

  return (
    <>
      <section aria-label={t.overviewSummaryLabel} className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
          {cards.map(card => (
            <Link
              key={card.id}
              data-id={card.id}
              href={card.href as Route}
              className="group h-full flex-col rounded-2xl border p-4 transition-colors outline-offset-2 outline-ring focus-visible:outline-2"
            >
              <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <OverviewCardIcon id={card.id} />
                  <span>{card.label}</span>
                </span>
                <ArrowUpRightIcon
                  className="size-4 shrink-0 opacity-60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100"
                  aria-hidden="true"
                />
              </div>
              <p className={card.largeValue ? 'mt-1.5 text-2xl font-semibold' : 'mt-1.5 truncate text-base font-medium'}>
                {card.value}
              </p>
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                {card.detail}
              </p>
            </Link>
          ))}
        </AnimatedBackground>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium">{t.recentPostsTitle}</h2>
            <MagneticButton asChild variant="quiet" size="sm">
              <Link href={routes.admin.posts}>
                <span>{t.managePostsLink}</span>
                <ArrowRightIcon aria-hidden="true" />
              </Link>
            </MagneticButton>
          </div>
          {recentPosts.length > 0 ? (
            <ul className="divide-y">
              <AnimatedBackground
                enableHover
                fullWidth
                className="h-full w-full rounded-lg bg-accent"
                transition={{
                  type: 'spring',
                  bounce: 0,
                  duration: 0.2,
                }}
              >
                {recentPosts.map(post => (
                  <li key={post.id} data-id={post.id} className="-mx-2 rounded-lg">
                    <Link
                      href={routes.admin.post(post.id)}
                      className="flex w-full items-baseline justify-between gap-4 rounded-lg px-2 py-2.5 text-sm outline-offset-2 outline-ring focus-visible:outline-2"
                    >
                      <span className="min-w-0 truncate font-medium text-foreground">
                        {post.title}
                      </span>
                      <time dateTime={post.updatedAt} className="shrink-0 text-xs text-muted-foreground sm:text-sm">
                        {formatDate(post.updatedAt, locale)}
                      </time>
                    </Link>
                  </li>
                ))}
              </AnimatedBackground>
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t.noPostsYet}</p>
          )}
        </section>

        <section className="space-y-3 rounded-2xl border p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium">{t.recentRunsTitle}</h2>
            <MagneticButton asChild variant="quiet" size="sm">
              <Link href={routes.admin.settingsAgent}>
                <span>{t.agentSettingsLink}</span>
                <ArrowRightIcon aria-hidden="true" />
              </Link>
            </MagneticButton>
          </div>
          {recentRuns.length > 0 ? (
            <ul className="divide-y">
              {recentRuns.map(run => (
                <li key={run.id} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
                  <span className="min-w-0 truncate font-mono text-foreground">{run.model}</span>
                  <span className="shrink-0 text-xs text-muted-foreground sm:text-sm">
                    {t.runStats(run.stepCount, run.totalTokens)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">{t.noRunsYet}</p>
          )}
        </section>
      </div>
    </>
  )
}
