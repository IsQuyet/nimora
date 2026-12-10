import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { Panes } from '@/components/layout/panes'
import { MarkdownComparison } from '@/modules/posts/ui/version-comparison'
import { HistoryMobileControls } from '@/modules/posts/ui/history-mobile-controls'
import { HistoryWorkbenchProvider } from '@/modules/posts/ui/history-navigation'
import { getAdminRevisionHistory } from '@/modules/posts/server/admin'
import type { PostRevisionHistory, PostRevisionSummary } from '@/modules/posts/history'
import { samePostContent } from '@/modules/posts/model'
import { restoreRevisionAction } from '@/modules/posts/server/actions/history'
import { RestoreForm } from '@/modules/posts/ui/restore-form'
import { REVISION_DETAILS_ANCHOR, routes } from '@/lib/routes'
import { getMessages, LOCALE_META, type Locale } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { cn } from '@/lib/utils'

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getRequestLocale()
  return { title: getMessages(locale).posts.revisionHistoryTitle }
}

type RevisionHistoryPageProps = {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

function getSourceLabels(locale: Locale): Record<PostRevisionSummary['source'], string> {
  const t = getMessages(locale)
  return {
    create: t.posts.sourceCreate,
    save: t.posts.sourceSave,
    publish: t.posts.sourcePublish,
    import: t.posts.sourceImport,
    restore: t.posts.sourceRestore,
    migration: t.posts.sourceMigration,
  }
}

function formatUtcTimestamp(iso: string, locale: Locale) {
  return new Intl.DateTimeFormat(LOCALE_META[locale].intlTag, {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(iso))
}

const pageLinkClassName = 'underline underline-offset-4 transition-colors hover:text-muted-foreground'

/** 一条修订的编号、时间、来源，以及它与草稿、发布版的关系。 */
function RevisionFacts({ revision, history, locale, className, showBaselinePicker = false }: {
  revision: Omit<PostRevisionSummary, 'charCount'> & { charCount?: number }
  history: PostRevisionHistory
  locale: Locale
  className: string
  showBaselinePicker?: boolean
}) {
  const { draft, published, selectedRevision, baseRevision, page } = history
  const t = getMessages(locale)
  const sourceLabels = getSourceLabels(locale)
  const activeBaseId = baseRevision?.id

  return (
    <div className={cn('flex flex-wrap text-xs text-muted-foreground', className)}>
      <span>{t.posts.revisionNumber(revision.id)}</span>
      <time dateTime={revision.createdAt}>
        {formatUtcTimestamp(revision.createdAt, locale)} UTC
      </time>
      <span>{sourceLabels[revision.source]}</span>
      {revision.charCount !== undefined && (
        <span className="font-mono tabular-nums">{t.posts.charCountLabel(revision.charCount)}</span>
      )}
      {revision.id === draft.revisionId && <span className="text-foreground">{t.posts.lastSavedRevision}</span>}
      {revision.id === published?.revisionId && <span className="text-foreground">{t.posts.currentlyPublishedRevision}</span>}
      {revision.restoredFromRevisionId !== null && (
        <Link
          href={routes.admin.postRevision(draft.id, {
            page,
            revisionId: revision.restoredFromRevisionId,
            baseRevisionId: activeBaseId,
          })}
          className="relative z-10 underline underline-offset-4 transition-colors hover:text-foreground"
        >
          {t.posts.restoredFromRevision(revision.restoredFromRevisionId)}
        </Link>
      )}
      {showBaselinePicker && (
        activeBaseId === revision.id ? (
          <span className="font-medium text-foreground">{t.posts.diffCurrentBaselineBadge}</span>
        ) : (
          <Link
            href={routes.admin.postRevision(draft.id, {
              page,
              revisionId: selectedRevision.id,
              baseRevisionId: revision.id,
            })}
            className="relative z-10 underline underline-offset-4 transition-colors hover:text-foreground"
          >
            {t.posts.diffCompareAsBaselineBtn}
          </Link>
        )
      )}
    </div>
  )
}

export default async function RevisionHistoryPage({ params, searchParams }: RevisionHistoryPageProps) {
  const { id } = await params
  const [locale, history] = await Promise.all([getRequestLocale(), getAdminRevisionHistory(id, await searchParams)])
  if (!history) notFound()
  const t = getMessages(locale)
  const sourceLabels = getSourceLabels(locale)
  const { draft, published, selectedRevision, baseRevision, revisions, page, pageCount, revisionCount } = history
  const activeBaseId = baseRevision?.id
  const customBaseline = baseRevision
    ? {
        label: t.posts.diffBaselineLabel,
        revisionId: baseRevision.id,
        detail: `${sourceLabels[baseRevision.source]} · ${formatUtcTimestamp(baseRevision.createdAt, locale)} UTC`,
        title: baseRevision.title,
        description: baseRevision.description,
        body: baseRevision.body,
        category: baseRevision.category,
        tags: baseRevision.tags,
        coverImage: baseRevision.coverImage,
        customPublishedAt: baseRevision.customPublishedAt,
      }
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
                  description={<p>{t.posts.revisionCountSummary(revisionCount)}</p>}
                />
                <div className="hidden space-y-6 md:block md:min-h-0 md:overflow-y-auto md:pr-1">
                  <ol aria-label={t.posts.revisionsListLabel} className="border-l">
                    {revisions.map(revision => {
                      const selected = selectedRevision.id === revision.id

                      return (
                        <li
                          key={revision.id}
                          className={cn(
                            'relative -ml-px space-y-1 rounded-r-xl border-l-2 py-2.5 pr-3 pl-4 transition-colors outline-offset-2 outline-ring hover:bg-accent/50 has-focus-visible:bg-accent/50 has-[>a:focus-visible]:outline-2',
                            selected ? 'border-foreground bg-accent/40' : 'border-transparent',
                          )}
                        >
                          <Link
                            href={routes.admin.postRevision(id, {
                              page,
                              revisionId: revision.id,
                              baseRevisionId: activeBaseId,
                            })}
                            aria-current={selected ? 'true' : undefined}
                            className={cn(
                              'block font-medium outline-none transition-colors after:absolute after:inset-0 after:rounded-r-xl after:content-[""] hover:text-foreground',
                              selected ? 'text-foreground' : 'text-muted-foreground',
                            )}
                          >
                            {revision.title}
                          </Link>
                          <RevisionFacts
                            revision={revision}
                            history={history}
                            locale={locale}
                            showBaselinePicker
                            className="gap-x-3 gap-y-0.5"
                          />
                        </li>
                      )
                    })}
                  </ol>
                  <nav aria-label={t.posts.revisionPagesLabel} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
                    {page > 1 && (
                      <Link
                        href={routes.admin.postHistoryPage(id, {
                          page: page - 1,
                          revisionId: selectedRevision.id,
                          baseRevisionId: activeBaseId,
                        })}
                        className={cn(pageLinkClassName, 'inline-flex items-center gap-1')}
                      >
                        <ChevronLeftIcon className="size-4" aria-hidden="true" />
                        <span>{t.posts.previousPage}</span>
                      </Link>
                    )}
                    <span className="text-muted-foreground">{t.posts.pageOf(page, pageCount)}</span>
                    {page < pageCount && (
                      <Link
                        href={routes.admin.postHistoryPage(id, {
                          page: page + 1,
                          revisionId: selectedRevision.id,
                          baseRevisionId: activeBaseId,
                        })}
                        className={cn(pageLinkClassName, 'inline-flex items-center gap-1')}
                      >
                        <span>{t.posts.nextPage}</span>
                        <ChevronRightIcon className="size-4" aria-hidden="true" />
                      </Link>
                    )}
                  </nav>
                </div>
              </>
            }
          >
            {/* 两栏并排时详情与列表同起于画布顶边，选中后页面回到顶端。上下排列时详情在列表之后，选中后滚到详情。 */}
            <section
              id={REVISION_DETAILS_ANCHOR}
              aria-label={t.posts.revisionDetailsLabel}
              className="scroll-mt-(--anchor-top) space-y-8 md:scroll-mt-(--canvas-top)"
            >
              <header className="space-y-2">
                <h2 className="text-xl font-medium">{selectedRevision.title}</h2>
                <RevisionFacts revision={selectedRevision} history={history} locale={locale} className="gap-x-4 gap-y-1" />
                {selectedRevision.description && (
                  <p className="text-muted-foreground">{selectedRevision.description}</p>
                )}
              </header>
              <div className="flex flex-wrap items-center gap-3">
                <RestoreForm
                  key={`${selectedRevision.id}:${draft.revisionId}`}
                  action={restoreRevisionAction.bind(null, id, {
                    revisionId: selectedRevision.id,
                    expectedRevisionId: draft.revisionId,
                  })}
                  disabled={samePostContent(selectedRevision, draft)}
                />
                {baseRevision && (
                  <Link
                    href={routes.admin.postRevision(id, { page, revisionId: selectedRevision.id })}
                    className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
                  >
                    {t.posts.diffClearBaselineBtn}
                  </Link>
                )}
              </div>
              <MarkdownComparison
                published={published}
                baseline={customBaseline}
                baselineSummary={baseRevision ? t.posts.diffBaselineRevisionSummary(baseRevision.id) : undefined}
                defaultViewMode="source"
                compared={{
                  label: t.posts.selectedRevisionLabel,
                  revisionId: selectedRevision.id,
                  detail: `${sourceLabels[selectedRevision.source]} · ${formatUtcTimestamp(selectedRevision.createdAt, locale)} UTC`,
                  title: selectedRevision.title,
                  description: selectedRevision.description,
                  body: selectedRevision.body,
                  category: selectedRevision.category,
                  tags: selectedRevision.tags,
                  coverImage: selectedRevision.coverImage,
                  customPublishedAt: selectedRevision.customPublishedAt,
                }}
              />
            </section>
          </Panes>
        </main>
        <HistoryMobileControls
          postId={id}
          revisions={revisions}
          selectedRevisionId={selectedRevision.id}
          baseRevisionId={activeBaseId}
          draftRevisionId={draft.revisionId}
          publishedRevisionId={published?.revisionId ?? null}
          page={page}
          pageCount={pageCount}
          revisionCount={revisionCount}
        />
      </HistoryWorkbenchProvider>
    </Canvas>
  )
}
