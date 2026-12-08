'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowDownIcon, ArrowUpIcon, ChevronLeftIcon, ChevronRightIcon, HistoryIcon } from 'lucide-react'
import { FloatingDock, FloatingDockButton, FloatingDockDivider } from '@/components/layout/floating-dock'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { formatDate, useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import type { PostRevisionSummary } from '../history'
import { useHistoryWorkbenchNavigation } from './history-navigation'

type HistoryMobileControlsProps = {
  postId: string
  revisions: readonly PostRevisionSummary[]
  selectedRevisionId: number
  baseRevisionId?: number
  draftRevisionId: number
  publishedRevisionId: number | null
  page: number
  pageCount: number
  revisionCount: number
}

/**
 * 移动端修订历史快捷控制台：
 * - 在底部 Dock 内同步 GitHub Diff 变更块的「上一处 / i / N / 下一处」跳转，并搭配右侧历史抽屉（含字数与基线切换）。
 */
export function HistoryMobileControls({
  postId,
  revisions,
  selectedRevisionId,
  baseRevisionId,
  draftRevisionId,
  publishedRevisionId,
  page,
  pageCount,
  revisionCount,
}: HistoryMobileControlsProps) {
  const { locale, t } = useI18n()
  const [open, setOpen] = useState(false)
  const workbenchNav = useHistoryWorkbenchNavigation()
  const activeHunk = workbenchNav?.activeIndex ?? -1
  const totalHunks = workbenchNav?.totalHunks ?? 0

  const sourceLabels: Record<PostRevisionSummary['source'], string> = {
    create: t.posts.sourceCreate,
    save: t.posts.sourceSave,
    publish: t.posts.sourcePublish,
    import: t.posts.sourceImport,
    restore: t.posts.sourceRestore,
    migration: t.posts.sourceMigration,
  }

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-[min(88vw,24rem)] gap-0 p-0">
          <div className="space-y-1 border-b border-border px-4 py-3.5 pr-12">
            <SheetTitle className="text-sm font-medium">
              {t.posts.revisionHistoryTitle}
            </SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              {t.posts.revisionsDrawerDesc}
            </SheetDescription>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            <ol className="border-l">
              {revisions.map(revision => {
                const selected = revision.id === selectedRevisionId
                return (
                  <li
                    key={revision.id}
                    className={cn(
                      'relative -ml-px space-y-1 rounded-r-xl border-l-2 py-2.5 pr-3 pl-4 transition-colors outline-offset-2 outline-ring hover:bg-accent/50 has-focus-visible:bg-accent/50 has-[>a:focus-visible]:outline-2',
                      selected ? 'border-foreground bg-accent/40' : 'border-transparent',
                    )}
                  >
                    <Link
                      href={routes.admin.postRevision(postId, {
                        page,
                        revisionId: revision.id,
                        baseRevisionId,
                      })}
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => setOpen(false)}
                      className={cn(
                        'block font-medium outline-none after:absolute after:inset-0 after:rounded-r-xl after:content-[""]',
                        selected ? 'text-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {revision.title || t.posts.untitled}
                    </Link>
                    <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
                      <span>{t.posts.revisionNumber(revision.id)}</span>
                      <span>{sourceLabels[revision.source]}</span>
                      <span className="font-mono tabular-nums">{t.posts.charCountLabel(revision.charCount)}</span>
                      <span>{formatDate(revision.createdAt, locale, 'short')}</span>
                      {revision.id === draftRevisionId && (
                        <span className="text-foreground">{t.posts.lastSavedRevision}</span>
                      )}
                      {revision.id === publishedRevisionId && (
                        <span className="text-foreground">{t.posts.currentlyPublishedRevision}</span>
                      )}
                      {revision.id === baseRevisionId ? (
                        <span className="text-foreground">{t.posts.diffCurrentBaselineBadge}</span>
                      ) : (
                        <Link
                          href={routes.admin.postRevision(postId, {
                            page,
                            revisionId: selectedRevisionId,
                            baseRevisionId: revision.id,
                          })}
                          onClick={() => setOpen(false)}
                          className="relative z-10 underline underline-offset-4 hover:text-foreground"
                        >
                          {t.posts.diffCompareAsBaselineBtn}
                        </Link>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>

            {pageCount > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-sm">
                {page > 1 ? (
                  <Link
                    href={routes.admin.postHistoryPage(postId, {
                      page: page - 1,
                      revisionId: selectedRevisionId,
                      baseRevisionId,
                    })}
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-1 underline underline-offset-4"
                  >
                    <ChevronLeftIcon className="size-4" aria-hidden="true" />
                    <span>{t.posts.previousPage}</span>
                  </Link>
                ) : (
                  <span />
                )}
                <span className="text-xs text-muted-foreground">{t.posts.pageOf(page, pageCount)}</span>
                {page < pageCount ? (
                  <Link
                    href={routes.admin.postHistoryPage(postId, {
                      page: page + 1,
                      revisionId: selectedRevisionId,
                      baseRevisionId,
                    })}
                    onClick={() => setOpen(false)}
                    className="inline-flex items-center gap-1 underline underline-offset-4"
                  >
                    <span>{t.posts.nextPage}</span>
                    <ChevronRightIcon className="size-4" aria-hidden="true" />
                  </Link>
                ) : (
                  <span />
                )}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <FloatingDock label={t.posts.historyDockLabel} visibility="mobile" hideOnScrollDown>
        {workbenchNav && totalHunks > 0 && (
          <>
            <FloatingDockButton
              icon={<ArrowUpIcon />}
              label={t.posts.diffPrev}
              disabled={activeHunk <= 0 && activeHunk !== -1}
              onClick={() =>
                workbenchNav.requestJump(activeHunk === -1 ? totalHunks - 1 : activeHunk - 1)
              }
            />
            <span className="px-1 font-mono text-xs tabular-nums text-muted-foreground">
              {activeHunk >= 0 ? `${activeHunk + 1}/${totalHunks}` : `0/${totalHunks}`}
            </span>
            <FloatingDockButton
              icon={<ArrowDownIcon />}
              label={t.posts.diffNext}
              disabled={activeHunk >= totalHunks - 1}
              onClick={() => workbenchNav.requestJump(activeHunk === -1 ? 0 : activeHunk + 1)}
            />
            <FloatingDockDivider />
          </>
        )}
        <FloatingDockButton
          icon={<HistoryIcon />}
          label={t.posts.openRevisionsDrawer}
          badge={revisionCount}
          onClick={() => setOpen(true)}
        />
      </FloatingDock>
    </>
  )
}
