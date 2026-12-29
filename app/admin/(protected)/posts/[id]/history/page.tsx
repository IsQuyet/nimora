import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { Panes } from '@/components/layout/panes'
import { getMessages, LOCALE_META, type Locale } from '@/lib/i18n'
import { REVISION_DETAILS_ANCHOR, routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import type { PostVersionHistory, PostVersionSummary } from '@/modules/posts/history'
import { formatShortVersionId } from '@/modules/posts/model'
import { rollbackVersionAction } from '@/modules/posts/server/actions/history'
import { getAdminVersionHistory } from '@/modules/posts/server/admin'
import { HistoryMobileControls } from '@/modules/posts/ui/history-mobile-controls'
import { HistoryWorkbenchProvider } from '@/modules/posts/ui/history-navigation'
import { RestoreForm } from '@/modules/posts/ui/restore-form'
import { MarkdownComparison } from '@/modules/posts/ui/version-comparison'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { getSiteShell } from '@/modules/site/server/site'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).posts.revisionHistoryTitle }
}

type VersionHistoryPageProps = {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function formatUtcTimestamp(iso: string, locale: Locale) {
  return new Intl.DateTimeFormat(LOCALE_META[locale].intlTag, {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(iso))
}

function VersionFacts({
  version,
  history,
  allIds,
  locale,
  className,
  showBaselinePicker = false,
}: {
  version: Omit<PostVersionSummary, 'charCount'> & { charCount?: number }
  history: PostVersionHistory
  allIds: readonly string[]
  locale: Locale
  className: string
  showBaselinePicker?: boolean
}) {
  const { post, selectedVersion, baseVersion } = history
  const t = getMessages(locale)
  const shortId = formatShortVersionId(version.id, allIds)
  const activeBaseId = baseVersion?.id

  return (
    <div className={cn('flex flex-wrap items-center text-xs text-muted-foreground', className)}>
      <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-foreground">{shortId}</code>
      <time dateTime={version.createdAt}>{formatUtcTimestamp(version.createdAt, locale)} UTC</time>
      {version.charCount !== undefined && (
        <span className="font-mono tabular-nums">{t.posts.charCountLabel(version.charCount)}</span>
      )}
      {version.id === post.currentVersionId && (
        <span className="font-medium text-foreground">{t.posts.currentVersionBadge}</span>
      )}
      {showBaselinePicker &&
        (activeBaseId === version.id ? (
          <span className="font-medium text-foreground">{t.posts.diffCurrentBaselineBadge}</span>
        ) : (
          <Link
            href={routes.admin.postVersion(post.id, {
              versionId: selectedVersion.id,
              baseVersionId: version.id,
            })}
            className="relative z-10 underline underline-offset-4 transition-colors hover:text-foreground"
          >
            {t.posts.diffCompareAsBaselineBtn}
          </Link>
        ))}
    </div>
  )
}

export default async function VersionHistoryPage({ params, searchParams }: VersionHistoryPageProps) {
  const { id } = await params
  const [locale, history, { preferences }] = await Promise.all([
    getRequestLocale(),
    getAdminVersionHistory(id, await searchParams),
    getSiteShell(),
  ])
  if (!history) notFound()

  const t = getMessages(locale)
  const { post, selectedVersion, baseVersion, versions } = history
  const allIds = versions.map(v => v.id)
  const selectedShortId = formatShortVersionId(selectedVersion.id, allIds)
  const selectedIndex = versions.findIndex(v => v.id === selectedVersion.id)
  const droppedCount = selectedIndex > 0 ? selectedIndex : 0

  // 默认基线：显式指定的 baseVersion，否则如果选中的是当前版本且有上一版则与上一版比较，否则与当前版本比较
  const fallbackBaseline =
    selectedVersion.id !== post.currentVersionId
      ? post
      : versions[1]
        ? null
        : null
  const effectiveBase = baseVersion ?? fallbackBaseline
  const baseShortId = baseVersion
    ? formatShortVersionId(baseVersion.id, allIds)
    : effectiveBase
      ? formatShortVersionId(post.currentVersionId, allIds)
      : null

  return (
    <Canvas>
      <HistoryWorkbenchProvider>
        <main>
          <Panes
            split="list-detail"
            side={
              <>
                <PageHeader
                  title={t.posts.revisionHistoryTitle}
                  back={{ href: routes.admin.post(id), label: t.posts.backToEditor }}
                  description={<p>{t.posts.versionCountSummary(versions.length)}</p>}
                />
                <div className="hidden space-y-6 md:block md:min-h-0 md:overflow-y-auto md:pr-1">
                  <ol aria-label={t.posts.revisionsListLabel} className="border-l">
                    {versions.map(version => {
                      const selected = selectedVersion.id === version.id
                      return (
                        <li
                          key={version.id}
                          className={cn(
                            'relative -ml-px space-y-1 rounded-r-xl border-l-2 py-2.5 pr-3 pl-4 transition-colors outline-offset-2 outline-ring hover:bg-accent/50',
                            selected ? 'border-foreground bg-accent/40' : 'border-transparent',
                          )}
                        >
                          <Link
                            href={routes.admin.postVersion(id, {
                              versionId: version.id,
                              baseVersionId: baseVersion?.id,
                            })}
                            aria-current={selected ? 'true' : undefined}
                            className={cn(
                              'block font-medium outline-none transition-colors after:absolute after:inset-0 after:rounded-r-xl after:content-[""] hover:text-foreground',
                              selected ? 'text-foreground' : 'text-muted-foreground',
                            )}
                          >
                            {version.title}
                          </Link>
                          <VersionFacts
                            version={version}
                            history={history}
                            allIds={allIds}
                            locale={locale}
                            showBaselinePicker
                            className="gap-x-3 gap-y-0.5"
                          />
                        </li>
                      )
                    })}
                  </ol>
                </div>
              </>
            }
          >
            <section
              id={REVISION_DETAILS_ANCHOR}
              aria-label={t.posts.revisionDetailsLabel}
              className="scroll-mt-(--anchor-top) space-y-8 md:scroll-mt-(--canvas-top)"
            >
              <header className="space-y-2">
                <h2 className="text-xl font-medium">{selectedVersion.title}</h2>
                <VersionFacts
                  version={selectedVersion}
                  history={history}
                  allIds={allIds}
                  locale={locale}
                  className="gap-x-4 gap-y-1"
                />
              </header>

              <div className="flex flex-wrap items-center gap-3">
                <RestoreForm
                  key={`${selectedVersion.id}:${post.currentVersionId}:${post.writeGeneration}`}
                  action={rollbackVersionAction.bind(null, id, {
                    targetVersionId: selectedVersion.id,
                    expectedVersionId: post.currentVersionId,
                    expectedWriteGeneration: post.writeGeneration,
                  })}
                  disabled={selectedVersion.id === post.currentVersionId}
                  targetShortId={selectedShortId}
                  droppedCount={droppedCount}
                />
                {baseVersion && (
                  <Link
                    href={routes.admin.postVersion(id, { versionId: selectedVersion.id })}
                    className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                  >
                    {t.posts.diffClearBaselineBtn}
                  </Link>
                )}
              </div>

              <MarkdownComparison
                baseline={
                  effectiveBase
                    ? {
                        label: baseVersion ? t.posts.diffBaselineLabel : t.posts.currentVersionBadge,
                        versionShortId: baseShortId,
                        title: effectiveBase.title,
                        date: effectiveBase.date,
                        body: effectiveBase.body,
                        category: effectiveBase.category,
                        tags: effectiveBase.tags,
                        coverImage: effectiveBase.coverImage,
                      }
                    : null
                }
                baselineSummary={baseShortId ? t.posts.diffVersionBaselineSummary(baseShortId) : undefined}
                defaultViewMode={preferences.diffDefaultView}
                defaultFoldUnchanged={preferences.diffFoldUnchanged}
                compared={{
                  label: t.posts.selectedRevisionLabel,
                  versionShortId: selectedShortId,
                  title: selectedVersion.title,
                  date: selectedVersion.date,
                  body: selectedVersion.body,
                  category: selectedVersion.category,
                  tags: selectedVersion.tags,
                  coverImage: selectedVersion.coverImage,
                }}
              />
            </section>
          </Panes>
        </main>

        <HistoryMobileControls
          postId={id}
          versions={versions}
          selectedVersionId={selectedVersion.id}
          baseVersionId={baseVersion?.id}
          currentVersionId={post.currentVersionId}
        />
      </HistoryWorkbenchProvider>
    </Canvas>
  )
}
