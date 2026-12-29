'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowDownIcon, ArrowUpIcon, HistoryIcon } from 'lucide-react'
import { FloatingDock, FloatingDockButton, FloatingDockDivider } from '@/components/layout/floating-dock'
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import { formatDate, useI18n } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { cn } from '@/lib/utils'
import type { PostVersionSummary } from '../history'
import { formatShortVersionId } from '../model'
import { useHistoryWorkbenchNavigation } from './history-navigation'

type HistoryMobileControlsProps = {
  postId: string
  versions: readonly PostVersionSummary[]
  selectedVersionId: string
  baseVersionId?: string
  currentVersionId: string
}

export function HistoryMobileControls({
  postId,
  versions,
  selectedVersionId,
  baseVersionId,
  currentVersionId,
}: HistoryMobileControlsProps) {
  const { locale, t } = useI18n()
  const [open, setOpen] = useState(false)
  const workbenchNav = useHistoryWorkbenchNavigation()
  const activeHunk = workbenchNav?.activeIndex ?? -1
  const totalHunks = workbenchNav?.totalHunks ?? 0
  const allIds = versions.map(v => v.id)

  return (
    <>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-[min(88vw,24rem)] gap-0 p-0">
          <div className="space-y-1 border-b border-border px-4 py-3.5 pr-12">
            <SheetTitle className="text-sm font-medium">{t.posts.revisionHistoryTitle}</SheetTitle>
            <SheetDescription className="text-xs text-muted-foreground">
              {t.posts.versionCountSummary(versions.length)}
            </SheetDescription>
          </div>

          <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
            <ol className="border-l">
              {versions.map(version => {
                const selected = version.id === selectedVersionId
                const shortId = formatShortVersionId(version.id, allIds)
                return (
                  <li
                    key={version.id}
                    className={cn(
                      'relative -ml-px space-y-1 rounded-r-xl border-l-2 py-2.5 pr-3 pl-4 transition-colors outline-offset-2 outline-ring hover:bg-accent/50',
                      selected ? 'border-foreground bg-accent/40' : 'border-transparent',
                    )}
                  >
                    <Link
                      href={routes.admin.postVersion(postId, {
                        versionId: version.id,
                        baseVersionId,
                      })}
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => setOpen(false)}
                      className={cn(
                        'block font-medium outline-none after:absolute after:inset-0 after:rounded-r-xl after:content-[""]',
                        selected ? 'text-foreground' : 'text-muted-foreground',
                      )}
                    >
                      {version.title || t.posts.untitled}
                    </Link>
                    <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
                      <code className="font-mono">{shortId}</code>
                      <span className="font-mono tabular-nums">{t.posts.charCountLabel(version.charCount)}</span>
                      <span>{formatDate(version.createdAt, locale, 'short')}</span>
                      {version.id === currentVersionId && (
                        <span className="text-foreground">{t.posts.currentVersionBadge}</span>
                      )}
                      {version.id === baseVersionId ? (
                        <span className="text-foreground">{t.posts.diffCurrentBaselineBadge}</span>
                      ) : (
                        <Link
                          href={routes.admin.postVersion(postId, {
                            versionId: selectedVersionId,
                            baseVersionId: version.id,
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
          </div>
        </SheetContent>
      </Sheet>

      <FloatingDock label={t.posts.historyDockLabel} visibility="mobile">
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
          badge={versions.length}
          onClick={() => setOpen(true)}
        />
      </FloatingDock>
    </>
  )
}
