'use client'

import type { Route } from 'next'
import Link from 'next/link'
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  BotIcon,
  FilesIcon,
  HardDriveIcon,
  ImageIcon,
  MessageSquareIcon,
  ShieldCheckIcon,
} from 'lucide-react'
import { AnimatedBackground } from '@/components/motion/animated-background'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { formatDate, useI18n, type Locale } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import type { PostSummary } from '@/modules/posts/model'

export type OverviewMetricCard = {
  id: 'posts' | 'media' | 'comments'
  href: string
  label: string
  value: string
  detail: string
  badge?: string
}

export type OverviewStatusTone = 'ok' | 'neutral' | 'warn'

export type OverviewStatusCard = {
  id: 'storage' | 'agent' | 'runtime'
  href: string
  label: string
  value: string
  detail: string
  statusBadge?: {
    label: string
    tone: OverviewStatusTone
  }
}

export type OverviewRecentPost = {
  id: string
  title: string
  status: PostSummary['status']
  updatedAt: string
}

export type OverviewRecentRun = {
  id: number
  model: string
  stepCount: number
  totalTokens: number
}

function MetricCardIcon({ id }: { id: OverviewMetricCard['id'] }) {
  switch (id) {
    case 'posts':
      return <FilesIcon className="size-4 shrink-0" aria-hidden="true" />
    case 'media':
      return <ImageIcon className="size-4 shrink-0" aria-hidden="true" />
    case 'comments':
      return <MessageSquareIcon className="size-4 shrink-0" aria-hidden="true" />
  }
}

function StatusCardIcon({ id }: { id: OverviewStatusCard['id'] }) {
  switch (id) {
    case 'storage':
      return <HardDriveIcon className="size-4 shrink-0" aria-hidden="true" />
    case 'agent':
      return <BotIcon className="size-4 shrink-0" aria-hidden="true" />
    case 'runtime':
      return <ShieldCheckIcon className="size-4 shrink-0" aria-hidden="true" />
  }
}

function statusBadgeVariant(tone: OverviewStatusTone): 'default' | 'secondary' | 'destructive' {
  if (tone === 'warn') return 'destructive'
  if (tone === 'ok') return 'secondary'
  return 'secondary'
}

/**
 * 后台概览三段式仪表盘：
 * 1. 内容与互动核心指标（3 张等高大字数卡）
 * 2. 系统与服务运行状态（3 张统一紧凑状态卡）
 * 3. 近期文章与 AI 运行动态（2 列列表）
 */
export function AdminOverviewPanels({
  metricCards,
  statusCards,
  recentPosts,
  recentRuns,
  locale,
}: {
  metricCards: OverviewMetricCard[]
  statusCards: OverviewStatusCard[]
  recentPosts: OverviewRecentPost[]
  recentRuns: OverviewRecentRun[]
  locale: Locale
}) {
  const { t: allMessages } = useI18n()
  const t = allMessages.admin
  const postStatusLabels: Record<PostSummary['status'], string> = {
    draft: allMessages.posts.statusDraft,
    published: allMessages.posts.statusPublished,
    modified: allMessages.posts.statusModified,
  }

  return (
    <div className="space-y-6">
      <section aria-label={t.overviewMetricsLabel} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
          {metricCards.map(card => (
            <Link
              key={card.id}
              data-id={card.id}
              href={card.href as Route}
              className="group flex h-full flex-col rounded-2xl border p-4 transition-colors outline-offset-2 outline-ring focus-visible:outline-2"
            >
              <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <MetricCardIcon id={card.id} />
                  <span className="truncate">{card.label}</span>
                  {card.badge && (
                    <Badge variant="default" className="ml-0.5 px-1.5 py-0 text-[11px]">
                      {card.badge}
                    </Badge>
                  )}
                </span>
                <ArrowUpRightIcon
                  className="size-4 shrink-0 opacity-60 transition-opacity duration-200 group-hover:opacity-100"
                  aria-hidden="true"
                />
              </div>
              <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                {card.value}
              </p>
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                {card.detail}
              </p>
            </Link>
          ))}
        </AnimatedBackground>
      </section>

      <section aria-label={t.overviewStatusLabel} className="grid grid-cols-1 gap-4 sm:grid-cols-3">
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
          {statusCards.map(card => (
            <Link
              key={card.id}
              data-id={card.id}
              href={card.href as Route}
              className="group flex h-full flex-col rounded-2xl border p-4 transition-colors outline-offset-2 outline-ring focus-visible:outline-2"
            >
              <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <StatusCardIcon id={card.id} />
                  <span className="truncate">{card.label}</span>
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  {card.statusBadge && (
                    <Badge
                      variant={statusBadgeVariant(card.statusBadge.tone)}
                      className="px-2 py-0 text-[11px]"
                    >
                      {card.statusBadge.label}
                    </Badge>
                  )}
                  <ArrowUpRightIcon
                    className="size-4 shrink-0 opacity-60 transition-opacity duration-200 group-hover:opacity-100"
                    aria-hidden="true"
                  />
                </div>
              </div>
              <p className="mt-2 truncate text-base font-medium text-foreground">
                {card.value}
              </p>
              <p className="mt-1 truncate text-xs text-muted-foreground sm:text-sm">
                {card.detail}
              </p>
            </Link>
          ))}
        </AnimatedBackground>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium">{t.recentPostsTitle}</h2>
            <Button asChild variant="quiet" size="sm">
              <Link href={routes.admin.posts}>
                <span>{t.managePostsLink}</span>
                <ArrowRightIcon aria-hidden="true" />
              </Link>
            </Button>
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
                      className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-sm outline-offset-2 outline-ring focus-visible:outline-2"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span className="truncate font-medium text-foreground">{post.title}</span>
                        <Badge
                          variant={post.status === 'published' ? 'secondary' : 'outline'}
                          className="shrink-0 px-1.5 py-0 text-[11px]"
                        >
                          {postStatusLabels[post.status]}
                        </Badge>
                      </span>
                      <time
                        dateTime={post.updatedAt}
                        className="shrink-0 text-xs text-muted-foreground sm:text-sm"
                      >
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
        </Card>

        <Card className="gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium">{t.recentRunsTitle}</h2>
            <Button asChild variant="quiet" size="sm">
              <Link href={routes.admin.settingsAgent}>
                <span>{t.agentSettingsLink}</span>
                <ArrowRightIcon aria-hidden="true" />
              </Link>
            </Button>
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
        </Card>
      </div>
    </div>
  )
}
