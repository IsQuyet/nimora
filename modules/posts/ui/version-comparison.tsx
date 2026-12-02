'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  MinusIcon,
  PlusIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import {
  computeGitHubSourceDiff,
  computeWordDiff,
  type BlockDiffEntry,
  type DiffLine,
  type MarkdownBlock,
  type SplitDiffRow,
  type TextSpanDiff,
} from '@/lib/text-diff'
import { computeSemanticBlockDiff } from '@/modules/markdown/semantic-diff'
import { cn } from '@/lib/utils'
import {
  postContentSchema,
  samePostContent,
  type PostContent,
  type PostContentInput,
  type PublishedPost,
} from '../model'
import { useHistoryWorkbenchNavigation } from './history-navigation'
import { MarkdownPreviewLoader } from '@/modules/markdown/ui/preview-loader'
import { MarkdownProse } from '@/modules/markdown/ui/prose'

export type ComparedVersion = PostContentInput & {
  label: string
  revisionId: number | null
  detail?: string
}

export type ComparisonViewMode = 'source' | 'diff' | 'rendered'

type MarkdownComparisonProps = {
  published: PublishedPost | null
  compared: ComparedVersion
  /** 可选自定义对比基线（未传时使用 published）。 */
  baseline?: ComparedVersion | null
  /** 自定义基线的头部摘要说明。 */
  baselineSummary?: string
  /** 默认视图模式（编辑器对照默认 'diff'，历史工作台默认 'source'）。 */
  defaultViewMode?: ComparisonViewMode
  /** 针对整个对照的操作，排在标题右侧。 */
  action?: ReactNode
  /** 默认展开全部未变更上下文块（用于正文内原地差异预览，保持阅读连贯性）。 */
  defaultShowAllContext?: boolean
}

function InlineWordDiff({ spans }: { spans: readonly TextSpanDiff[] }) {
  return (
    <>
      {spans.map((span, index) => {
        if (span.kind === 'equal') return <span key={index}>{span.text}</span>
        if (span.kind === 'remove') {
          return (
            <del
              key={index}
              className="rounded-sm bg-destructive/15 px-0.5 text-destructive line-through decoration-destructive/70"
            >
              {span.text}
            </del>
          )
        }
        return (
          <ins
            key={index}
            className="rounded-sm bg-diff-add/15 px-0.5 text-diff-add no-underline"
          >
            {span.text}
          </ins>
        )
      })}
    </>
  )
}

function ModifiedBlockView({
  oldBlock,
  newBlock,
  wordDiff,
  badgeLabel,
}: {
  oldBlock: MarkdownBlock
  newBlock: MarkdownBlock
  wordDiff: readonly TextSpanDiff[]
  badgeLabel: string
}) {
  const levelChanged =
    oldBlock.kind === 'heading' &&
    newBlock.kind === 'heading' &&
    oldBlock.level !== newBlock.level

  return (
    <div className="rounded-r-lg border-l-2 border-foreground/45 bg-muted/35 px-3.5 py-2.5">
      <div className="mb-1.5 flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
        <span>~ {badgeLabel}</span>
        {levelChanged && (
          <span className="font-mono">
            H{oldBlock.level} → H{newBlock.level}
          </span>
        )}
      </div>
      <MarkdownProse className="max-w-none">
        {newBlock.kind === 'heading' ? (
          <p className="m-0 text-base font-medium leading-snug text-foreground">
            <InlineWordDiff spans={wordDiff} />
          </p>
        ) : newBlock.kind === 'blockquote' ? (
          <blockquote className="my-0 whitespace-pre-wrap">
            <InlineWordDiff spans={wordDiff} />
          </blockquote>
        ) : (
          <p className="my-0 whitespace-pre-wrap leading-relaxed">
            <InlineWordDiff spans={wordDiff} />
          </p>
        )}
      </MarkdownProse>
    </div>
  )
}

function DiffBlockRow({ entry }: { entry: BlockDiffEntry }) {
  const { t } = useI18n()

  if (entry.kind === 'context') {
    return (
      <div className="px-3 py-1 opacity-85">
        <MarkdownProse className="max-w-none">
          <MarkdownPreviewLoader source={entry.block.raw} />
        </MarkdownProse>
      </div>
    )
  }

  if (entry.kind === 'remove') {
    return (
      <div className="rounded-r-lg border-l-2 border-destructive/80 bg-destructive/8 px-3.5 py-2.5">
        <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-medium text-destructive">
          <MinusIcon className="size-3" aria-hidden="true" />
          <span>{t.posts.diffBlockRemoved}</span>
        </div>
        <MarkdownProse className="max-w-none">
          <MarkdownPreviewLoader source={entry.block.raw} />
        </MarkdownProse>
      </div>
    )
  }

  if (entry.kind === 'add') {
    return (
      <div className="rounded-r-lg border-l-2 border-diff-add/85 bg-diff-add/10 px-3.5 py-2.5">
        <div className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-diff-add/15 px-2 py-0.5 text-[11px] font-medium text-diff-add">
          <PlusIcon className="size-3" aria-hidden="true" />
          <span>{t.posts.diffBlockAdded}</span>
        </div>
        <MarkdownProse className="max-w-none">
          <MarkdownPreviewLoader source={entry.block.raw} />
        </MarkdownProse>
      </div>
    )
  }

  return (
    <ModifiedBlockView
      oldBlock={entry.oldBlock}
      newBlock={entry.newBlock}
      wordDiff={entry.wordDiff}
      badgeLabel={t.posts.diffBlockModified}
    />
  )
}

/**
 * 视觉块级 Markdown Diff 视图：
 * - 按语义块识别增删改，段落与标题内高亮词/字符级变化；
 * - 配有「上一处 / 下一处」Diff 块快速跳转导航与「展开全文 / 仅看变更」上下文切换。
 */
export function MarkdownVisualBlockDiff({
  before,
  after,
  compact = false,
  defaultShowAllContext = false,
}: {
  before: string
  after: string
  compact?: boolean
  defaultShowAllContext?: boolean
}) {
  const { t } = useI18n()
  const [expandedFoldIds, setExpandedFoldIds] = useState<string[]>([])
  const [showAllContext, setShowAllContext] = useState(defaultShowAllContext)
  const [activeDiffIndex, setActiveDiffIndex] = useState(-1)
  const diffNodeRefs = useRef<(HTMLDivElement | null)[]>([])

  const diff = useMemo(() => computeSemanticBlockDiff(before, after, 1), [before, after])

  const diffOrdinals = useMemo(() => {
    const map = new Map<number, number>()
    let count = 0
    diff.hunks.forEach((hunk, hunkIdx) => {
      if (hunk.kind === 'add' || hunk.kind === 'remove' || hunk.kind === 'modify') {
        map.set(hunkIdx, count)
        count += 1
      }
    })
    return { map, total: count }
  }, [diff.hunks])

  const hasFoldedHunks = useMemo(
    () => diff.hunks.some(hunk => hunk.kind === 'folded'),
    [diff.hunks],
  )

  if (!diff.hasChanges) {
    return (
      <p className="rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
        {t.posts.diffNoBodyChanges}
      </p>
    )
  }

  const toggleFold = (id: string) => {
    setExpandedFoldIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id],
    )
  }

  const jumpToDiff = (targetIdx: number) => {
    if (diffOrdinals.total === 0) return
    const bounded = Math.max(0, Math.min(diffOrdinals.total - 1, targetIdx))
    setActiveDiffIndex(bounded)
    diffNodeRefs.current[bounded]?.scrollIntoView?.({
      behavior: 'smooth',
      block: 'center',
    })
  }

  const totalDiffs = diffOrdinals.total

  return (
    <div className={cn('space-y-3', compact && 'text-sm')}>
      <div
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-background/95 px-3 py-2 text-xs text-muted-foreground"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono">
            {t.posts.diffSummaryCounts(diff.addedBlocks, diff.removedBlocks, diff.modifiedBlocks)}
          </span>
          {!compact && hasFoldedHunks && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={showAllContext}
              onClick={() => setShowAllContext(prev => !prev)}
              className="h-6 px-2 text-xs"
            >
              {showAllContext ? t.posts.diffFoldUnchangedContext : t.posts.diffShowFullContext}
            </Button>
          )}
        </div>

        {totalDiffs > 0 && (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={t.posts.diffPrev}
              title={t.posts.diffPrev}
              disabled={activeDiffIndex <= 0 && activeDiffIndex !== -1}
              onClick={() => jumpToDiff(activeDiffIndex === -1 ? totalDiffs - 1 : activeDiffIndex - 1)}
              className="h-6 gap-1 px-2 text-xs"
            >
              <ArrowUpIcon className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t.posts.diffPrev}</span>
            </Button>
            <span className="min-w-10 text-center font-mono text-[11px] tabular-nums text-foreground">
              {activeDiffIndex >= 0 ? `${activeDiffIndex + 1} / ${totalDiffs}` : `0 / ${totalDiffs}`}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={t.posts.diffNext}
              title={t.posts.diffNext}
              disabled={activeDiffIndex >= totalDiffs - 1}
              onClick={() => jumpToDiff(activeDiffIndex === -1 ? 0 : activeDiffIndex + 1)}
              className="h-6 gap-1 px-2 text-xs"
            >
              <span className="hidden sm:inline">{t.posts.diffNext}</span>
              <ArrowDownIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>

      <div className="space-y-3">
        {diff.hunks.map((hunk, index) => {
          if (hunk.kind !== 'folded') {
            const ordinal = diffOrdinals.map.get(index)
            const isActiveDiff = ordinal !== undefined && ordinal === activeDiffIndex
            if (ordinal === undefined) {
              return <DiffBlockRow key={`entry-${index}`} entry={hunk} />
            }
            return (
              <div
                key={`entry-${index}`}
                ref={node => {
                  diffNodeRefs.current[ordinal] = node
                }}
                data-diff-index={ordinal}
                data-diff-active={isActiveDiff ? 'true' : undefined}
                className={cn(
                  'scroll-mt-32 rounded-r-lg transition-shadow',
                  isActiveDiff && 'ring-2 ring-foreground/45',
                )}
              >
                <DiffBlockRow entry={hunk} />
              </div>
            )
          }

          if (showAllContext) {
            return (
              <div key={hunk.id} className="space-y-3">
                {hunk.blocks.map((block, blockIndex) => (
                  <DiffBlockRow
                    key={`${hunk.id}-${blockIndex}`}
                    entry={{ kind: 'context', block }}
                  />
                ))}
              </div>
            )
          }

          const expanded = expandedFoldIds.includes(hunk.id)
          if (!expanded) {
            return (
              <button
                key={hunk.id}
                type="button"
                onClick={() => toggleFold(hunk.id)}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-border bg-muted/25 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
              >
                <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                <span>{t.posts.diffFoldedBlocks(hunk.count)}</span>
              </button>
            )
          }

          return (
            <div key={hunk.id} className="space-y-2 rounded-lg border border-border/60 bg-muted/15 p-2">
              <button
                type="button"
                onClick={() => toggleFold(hunk.id)}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md py-1 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
              >
                <ChevronUpIcon className="size-3.5" aria-hidden="true" />
                <span>{t.posts.diffCollapseFolded}</span>
              </button>
              {hunk.blocks.map((block, blockIndex) => (
                <DiffBlockRow
                  key={`${hunk.id}-${blockIndex}`}
                  entry={{ kind: 'context', block }}
                />
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function UnifiedSourceDiffRows({ lines }: { lines: readonly DiffLine[] }) {
  return (
    <div className="divide-y divide-border/30 font-mono text-xs">
      {lines.map((line, lineIdx) => (
        <div
          key={lineIdx}
          data-diff-line-kind={line.kind}
          className={cn(
            'grid grid-cols-[2.25rem_2.25rem_1.25rem_minmax(0,1fr)] items-start gap-x-1 px-2 py-0.5 leading-5',
            line.kind === 'remove' && 'bg-destructive/12 text-destructive',
            line.kind === 'add' && 'bg-diff-add/12 text-diff-add',
            line.kind === 'context' && 'text-foreground/85',
          )}
        >
          <span className="select-none text-right text-[11px] text-muted-foreground tabular-nums">
            {line.oldLine ?? ''}
          </span>
          <span className="select-none text-right text-[11px] text-muted-foreground tabular-nums">
            {line.newLine ?? ''}
          </span>
          <span aria-hidden="true" className="select-none text-center">
            {line.kind === 'remove' ? '-' : line.kind === 'add' ? '+' : ' '}
          </span>
          <span className="min-w-0 whitespace-pre-wrap break-all">{line.text || ' '}</span>
        </div>
      ))}
    </div>
  )
}

function SplitSourceDiffRows({
  rows,
}: {
  rows: readonly SplitDiffRow[]
}) {
  return (
    <>
      {rows.map((row, rowIdx) => (
        <tr key={rowIdx} className="border-t border-border/35 first:border-t-0">
          <td className="w-10 select-none border-r border-border/50 px-1.5 py-0.5 text-right text-[11px] text-muted-foreground tabular-nums">
            {row.leftKind !== 'empty' ? (row.leftLine ?? '') : ''}
          </td>
          <td
            data-diff-side="left"
            data-diff-kind={row.leftKind}
            className={cn(
              'w-1/2 px-2.5 py-0.5 align-top leading-5 whitespace-pre-wrap break-all',
              row.leftKind === 'remove' && 'bg-destructive/12 text-destructive',
              row.leftKind === 'context' && 'text-foreground/85',
              row.leftKind === 'empty' && 'bg-muted/20',
            )}
          >
            {row.leftKind !== 'empty' ? (
              <div className="flex gap-1.5">
                <span aria-hidden="true" className="w-3 shrink-0 select-none">
                  {row.leftKind === 'remove' ? '-' : ' '}
                </span>
                <span className="min-w-0">{row.leftText || ' '}</span>
              </div>
            ) : null}
          </td>
          <td className="w-10 select-none border-x border-border/50 px-1.5 py-0.5 text-right text-[11px] text-muted-foreground tabular-nums">
            {row.rightKind !== 'empty' ? (row.rightLine ?? '') : ''}
          </td>
          <td
            data-diff-side="right"
            data-diff-kind={row.rightKind}
            className={cn(
              'w-1/2 px-2.5 py-0.5 align-top leading-5 whitespace-pre-wrap break-all',
              row.rightKind === 'add' && 'bg-diff-add/12 text-diff-add',
              row.rightKind === 'context' && 'text-foreground/85',
              row.rightKind === 'empty' && 'bg-muted/20',
            )}
          >
            {row.rightKind !== 'empty' ? (
              <div className="flex gap-1.5">
                <span aria-hidden="true" className="w-3 shrink-0 select-none">
                  {row.rightKind === 'add' ? '+' : ' '}
                </span>
                <span className="min-w-0">{row.rightText || ' '}</span>
              </div>
            ) : null}
          </td>
        </tr>
      ))}
    </>
  )
}

/**
 * GitHub 风格源码级 Diff 视图：
 * - 宽屏（>= @3xl）默认渲染左右分栏 Split View，左侧仅展示基线上下文与删除行，右侧仅展示目标上下文与新增行；
 * - 窄屏及抽屉预览（或 unifiedOnly）自动切换为统一单栏「先删后增」视图，支持未变更代码折叠与变更块上下跳转。
 */
export function GitHubSourceDiff({
  before,
  after,
  beforeLabel,
  afterLabel,
  compact = false,
  unifiedOnly = false,
}: {
  before: string
  after: string
  beforeLabel?: string
  afterLabel?: string
  compact?: boolean
  unifiedOnly?: boolean
}) {
  const { t } = useI18n()
  const workbenchNav = useHistoryWorkbenchNavigation()
  const [expandedFoldIds, setExpandedFoldIds] = useState<string[]>([])
  const [showAllContext, setShowAllContext] = useState(false)
  const [activeHunkIndex, setActiveHunkIndex] = useState(-1)
  const splitHunkRefs = useRef<(HTMLTableSectionElement | null)[]>([])
  const unifiedHunkRefs = useRef<(HTMLDivElement | null)[]>([])
  const handledJumpSeqRef = useRef<number>(0)

  const diff = useMemo(() => computeGitHubSourceDiff(before, after, 3), [before, after])

  const changeOrdinals = useMemo(() => {
    const map = new Map<number, number>()
    let count = 0
    diff.hunks.forEach((hunk, idx) => {
      if (hunk.kind === 'change') {
        map.set(idx, count)
        count += 1
      }
    })
    return { map, total: count }
  }, [diff.hunks])

  const hasFoldedLines = useMemo(
    () => diff.hunks.some(hunk => hunk.kind === 'folded'),
    [diff.hunks],
  )

  const totalHunks = changeOrdinals.total
  const reportSummary = workbenchNav?.reportSummary
  const jumpCommand = workbenchNav?.jumpCommand ?? null

  useEffect(() => {
    if (compact || !reportSummary) return
    reportSummary({ activeIndex: activeHunkIndex, totalHunks })
  }, [activeHunkIndex, compact, reportSummary, totalHunks])

  useEffect(() => {
    if (compact || !reportSummary) return
    return () => reportSummary({ activeIndex: -1, totalHunks: 0 })
  }, [compact, reportSummary])

  const jumpToHunk = useCallback((targetIdx: number) => {
    if (totalHunks === 0) return
    const bounded = Math.max(0, Math.min(totalHunks - 1, targetIdx))
    setActiveHunkIndex(bounded)
    const splitEl = splitHunkRefs.current[bounded]
    const unifiedEl = unifiedHunkRefs.current[bounded]
    const candidate = unifiedEl && unifiedEl.offsetParent !== null ? unifiedEl : splitEl ?? unifiedEl
    candidate?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  }, [totalHunks])

  useEffect(() => {
    if (compact || !jumpCommand) return
    if (jumpCommand.seq === handledJumpSeqRef.current) return
    handledJumpSeqRef.current = jumpCommand.seq
    const target = jumpCommand.index
    void Promise.resolve().then(() => jumpToHunk(target))
  }, [compact, jumpCommand, jumpToHunk])

  if (!diff.hasChanges) {
    return (
      <p className="rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-xs text-muted-foreground">
        {t.posts.diffNoBodyChanges}
      </p>
    )
  }

  const toggleFold = (id: string) => {
    setExpandedFoldIds(prev => (prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]))
  }

  const leftHeader = beforeLabel ?? t.posts.diffBaselineLabel
  const rightHeader = afterLabel ?? t.posts.diffTargetLabel

  return (
    <div className={cn('space-y-3', compact && 'text-xs')}>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/80 bg-background/95 px-3 py-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono">
            {t.posts.diffSourceSummaryCounts(diff.addedLines, diff.removedLines)}
          </span>
          {!compact && hasFoldedLines && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-pressed={showAllContext}
              onClick={() => setShowAllContext(prev => !prev)}
              className="h-6 px-2 text-xs"
            >
              {showAllContext ? t.posts.diffFoldUnchangedContext : t.posts.diffShowFullContext}
            </Button>
          )}
        </div>

        {totalHunks > 0 && (
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={t.posts.diffPrev}
              title={t.posts.diffPrev}
              disabled={activeHunkIndex <= 0 && activeHunkIndex !== -1}
              onClick={() => jumpToHunk(activeHunkIndex === -1 ? totalHunks - 1 : activeHunkIndex - 1)}
              className="h-6 gap-1 px-2 text-xs"
            >
              <ArrowUpIcon className="size-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t.posts.diffPrev}</span>
            </Button>
            <span className="min-w-10 text-center font-mono text-[11px] tabular-nums text-foreground">
              {activeHunkIndex >= 0 ? `${activeHunkIndex + 1} / ${totalHunks}` : `0 / ${totalHunks}`}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label={t.posts.diffNext}
              title={t.posts.diffNext}
              disabled={activeHunkIndex >= totalHunks - 1}
              onClick={() => jumpToHunk(activeHunkIndex === -1 ? 0 : activeHunkIndex + 1)}
              className="h-6 gap-1 px-2 text-xs"
            >
              <span className="hidden sm:inline">{t.posts.diffNext}</span>
              <ArrowDownIcon className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>

      {!unifiedOnly && (
        <div className="hidden overflow-x-auto rounded-lg border border-border @lg:block">
          <table aria-label={t.posts.sourceDiffViewMode} className="w-full min-w-[32rem] table-fixed border-collapse text-left font-mono text-xs">
            <thead className="border-b border-border bg-muted/40 text-[11px] font-medium text-muted-foreground">
              <tr>
                <th colSpan={2} className="w-1/2 border-r border-border px-3 py-1.5 font-medium">
                  {leftHeader}
                </th>
                <th colSpan={2} className="w-1/2 px-3 py-1.5 font-medium">
                  {rightHeader}
                </th>
              </tr>
            </thead>
            {diff.hunks.map((hunk, hunkIdx) => {
              if (hunk.kind === 'folded') {
                const expanded = showAllContext || expandedFoldIds.includes(hunk.id)
                if (!expanded) {
                  return (
                    <tbody key={hunk.id} className="border-t border-border/60 bg-muted/20">
                      <tr>
                        <td colSpan={4} className="p-0">
                          <button
                            type="button"
                            onClick={() => toggleFold(hunk.id)}
                            className="flex w-full cursor-pointer items-center justify-center gap-1.5 px-3 py-1.5 font-sans text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                          >
                            <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                            <span>{t.posts.diffFoldedLines(hunk.count)}</span>
                          </button>
                        </td>
                      </tr>
                    </tbody>
                  )
                }

                return (
                  <tbody key={hunk.id} className="border-t border-border/60">
                    {!showAllContext && (
                      <tr className="bg-muted/20">
                        <td colSpan={4} className="p-0">
                          <button
                            type="button"
                            onClick={() => toggleFold(hunk.id)}
                            className="flex w-full cursor-pointer items-center justify-center gap-1.5 px-3 py-1 font-sans text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                          >
                            <ChevronUpIcon className="size-3.5" aria-hidden="true" />
                            <span>{t.posts.diffCollapseFolded}</span>
                          </button>
                        </td>
                      </tr>
                    )}
                    <SplitSourceDiffRows rows={hunk.rows} />
                  </tbody>
                )
              }

              const ordinal = changeOrdinals.map.get(hunkIdx) ?? 0
              const isActive = ordinal === activeHunkIndex
              return (
                <tbody
                  key={`split-hunk-${hunkIdx}`}
                  ref={node => {
                    splitHunkRefs.current[ordinal] = node
                  }}
                  data-diff-hunk={ordinal}
                  data-diff-active={isActive ? 'true' : undefined}
                  className={cn(
                    'scroll-mt-24 border-t border-border/70',
                    isActive && 'ring-2 ring-inset ring-foreground/45',
                  )}
                >
                  <SplitSourceDiffRows rows={hunk.rows} />
                </tbody>
              )
            })}
          </table>
        </div>
      )}

      <div className={cn('space-y-2', !unifiedOnly && '@lg:hidden')}>
        {diff.hunks.map((hunk, hunkIdx) => {
          if (hunk.kind === 'folded') {
            const expanded = showAllContext || expandedFoldIds.includes(hunk.id)
            if (!expanded) {
              return (
                <button
                  key={hunk.id}
                  type="button"
                  onClick={() => toggleFold(hunk.id)}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-border bg-muted/25 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                >
                  <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                  <span>{t.posts.diffFoldedLines(hunk.count)}</span>
                </button>
              )
            }
            return (
              <div key={hunk.id} className="overflow-hidden rounded-lg border border-border/70">
                {!showAllContext && (
                  <button
                    type="button"
                    onClick={() => toggleFold(hunk.id)}
                    className="flex w-full cursor-pointer items-center justify-center gap-1.5 border-b border-border/60 bg-muted/25 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                  >
                    <ChevronUpIcon className="size-3.5" aria-hidden="true" />
                    <span>{t.posts.diffCollapseFolded}</span>
                  </button>
                )}
                <UnifiedSourceDiffRows lines={hunk.unifiedLines} />
              </div>
            )
          }

          const ordinal = changeOrdinals.map.get(hunkIdx) ?? 0
          const isActive = ordinal === activeHunkIndex
          return (
            <div
              key={`unified-hunk-${hunkIdx}`}
              ref={node => {
                unifiedHunkRefs.current[ordinal] = node
              }}
              data-diff-hunk={ordinal}
              data-diff-active={isActive ? 'true' : undefined}
              className={cn(
                'scroll-mt-24 overflow-hidden rounded-lg border border-border transition-shadow',
                isActive && 'ring-2 ring-foreground/45',
              )}
            >
              <UnifiedSourceDiffRows lines={hunk.unifiedLines} />
            </div>
          )
        })}
      </div>
    </div>
  )
}

type MetadataDiffRow = {
  key: string
  label: string
  spans: TextSpanDiff[]
}

function MetadataDiffSection({
  before,
  after,
}: {
  before: PostContent
  after: PostContent
}) {
  const { t, formatDate } = useI18n()

  const rows: MetadataDiffRow[] = []
  if (before.title !== after.title) {
    rows.push({
      key: 'title',
      label: t.posts.fieldTitle,
      spans: computeWordDiff(before.title || t.posts.untitled, after.title || t.posts.untitled),
    })
  }
  if (before.description !== after.description) {
    rows.push({
      key: 'description',
      label: t.posts.fieldSummary,
      spans: computeWordDiff(
        before.description || t.posts.noSummary,
        after.description || t.posts.noSummary,
      ),
    })
  }
  if (before.category !== after.category) {
    rows.push({
      key: 'category',
      label: t.posts.fieldCategory,
      spans: computeWordDiff(before.category || '—', after.category || '—'),
    })
  }
  const beforeTags = new Set(before.tags)
  const afterTags = new Set(after.tags)
  const tagsChanged =
    beforeTags.size !== afterTags.size ||
    before.tags.some(tag => !afterTags.has(tag))
  if (tagsChanged) {
    const tagSpans: TextSpanDiff[] = []
    for (const tag of before.tags) {
      if (!afterTags.has(tag)) tagSpans.push({ kind: 'remove', text: `#${tag}` })
    }
    for (const tag of after.tags) {
      if (beforeTags.has(tag)) tagSpans.push({ kind: 'equal', text: ` #${tag}` })
      else tagSpans.push({ kind: 'add', text: `#${tag}` })
    }
    rows.push({
      key: 'tags',
      label: t.posts.fieldTags,
      spans: tagSpans,
    })
  }
  if (before.coverImage !== after.coverImage) {
    rows.push({
      key: 'cover',
      label: t.posts.fieldCover,
      spans: computeWordDiff(before.coverImage || '—', after.coverImage || '—'),
    })
  }
  if (before.customPublishedAt !== after.customPublishedAt) {
    rows.push({
      key: 'publishTime',
      label: t.posts.fieldPublishTime,
      spans: computeWordDiff(
        before.customPublishedAt ? formatDate(before.customPublishedAt, 'long') : t.posts.autoPublishTime,
        after.customPublishedAt ? formatDate(after.customPublishedAt, 'long') : t.posts.autoPublishTime,
      ),
    })
  }

  if (rows.length === 0) return null

  return (
    <section aria-label={t.posts.diffMetadataSection} className="space-y-2 rounded-lg border border-border bg-muted/20 p-3.5">
      <h4 className="text-xs font-medium text-muted-foreground">{t.posts.diffMetadataSection}</h4>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        {rows.map(row => (
          <div key={row.key} className="contents">
            <dt className="pt-0.5 text-xs font-medium text-muted-foreground">{row.label}</dt>
            <dd className="min-w-0 break-words">
              <InlineWordDiff spans={row.spans} />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function VersionPanel({
  label,
  revisionId,
  detail,
  title,
  description,
  body,
  category,
  tags,
  coverImage,
  customPublishedAt,
}: ComparedVersion) {
  const { t, formatDate } = useI18n()
  const hasMetadata = Boolean(category || (tags && tags.length > 0) || coverImage || customPublishedAt)

  return (
    <article aria-label={label} className="min-w-0 space-y-4 rounded-lg border border-border p-4">
      <header className="space-y-1 border-b border-border pb-3">
        <h3 className="font-medium">{label}</h3>
        <p className="text-xs text-muted-foreground">
          {revisionId === null ? t.posts.notSavedToRevision : t.posts.revisionNumber(revisionId)}
          {detail ? ` · ${detail}` : ''}
        </p>
      </header>
      <section aria-label={t.posts.panelTitleSuffix(label)} className="space-y-1">
        <h4 className="text-xs font-medium text-muted-foreground">{t.posts.fieldTitle}</h4>
        <p>{title || t.posts.untitled}</p>
      </section>
      <section aria-label={t.posts.panelSummarySuffix(label)} className="space-y-1">
        <h4 className="text-xs font-medium text-muted-foreground">{t.posts.fieldSummary}</h4>
        {description ? <p>{description}</p> : <p className="text-muted-foreground">{t.posts.noSummary}</p>}
      </section>
      {hasMetadata && (
        <section aria-label={t.posts.metadataHeading} className="space-y-1.5 text-xs">
          <h4 className="font-medium text-muted-foreground">{t.posts.metadataHeading}</h4>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            {category && (
              <>
                <dt className="text-muted-foreground">{t.posts.fieldCategory}</dt>
                <dd>{category}</dd>
              </>
            )}
            {tags && tags.length > 0 && (
              <>
                <dt className="text-muted-foreground">{t.posts.fieldTags}</dt>
                <dd>{tags.map(tag => `#${tag}`).join(' ')}</dd>
              </>
            )}
            {coverImage && (
              <>
                <dt className="text-muted-foreground">{t.posts.fieldCover}</dt>
                <dd className="truncate font-mono">{coverImage}</dd>
              </>
            )}
            {customPublishedAt && (
              <>
                <dt className="text-muted-foreground">{t.posts.fieldPublishTime}</dt>
                <dd>{formatDate(customPublishedAt, 'long')}</dd>
              </>
            )}
          </dl>
        </section>
      )}
      <section aria-label={t.posts.panelBodySuffix(label)} className="space-y-1">
        <h4 className="text-xs font-medium text-muted-foreground">{t.posts.fieldBody}</h4>
        <MarkdownProse className="max-w-none">
          {body ? <MarkdownPreviewLoader source={body} /> : <p>{t.posts.noBody}</p>}
        </MarkdownProse>
      </section>
    </article>
  )
}

/**
 * 在正常阅读版式下对照两个渲染版本：
 * - 默认采用视觉块级 Diff，支持「上一处 / 下一处」差异导航、完整文章上下文与折叠切换；
 * - 支持一键切换回「成文对照」模式（宽屏双栏并排，窄屏单栏标签页切换，避免长页面双倍堆叠）。
 */
export function MarkdownComparison({
  published,
  compared,
  baseline: customBaseline = null,
  baselineSummary,
  defaultViewMode = 'diff',
  action,
  defaultShowAllContext = false,
}: MarkdownComparisonProps) {
  const { t, formatDate } = useI18n()
  const [viewMode, setViewMode] = useState<ComparisonViewMode>(defaultViewMode)
  const [mobileRenderedTab, setMobileRenderedTab] = useState<'published' | 'compared'>('compared')

  const baselinePanelProps = useMemo<ComparedVersion | null>(
    () =>
      customBaseline
        ? customBaseline
        : published
          ? {
              label: t.posts.publishedVersionLabel,
              revisionId: published.revisionId,
              detail: `${t.posts.publicationLabel(published.publicationId)} · ${formatDate(published.publishedAt, 'short')}`,
              title: published.title,
              description: published.description,
              body: published.body,
              category: published.category,
              tags: published.tags,
              coverImage: published.coverImage,
              customPublishedAt: published.customPublishedAt,
            }
          : null,
    [customBaseline, formatDate, published, t.posts],
  )

  const normalizedCompared = useMemo(() => {
    const parsed = postContentSchema.safeParse(compared)
    if (parsed.success) return parsed.data
    return {
      title: compared.title ?? '',
      description: compared.description ?? '',
      body: compared.body ?? '',
      category: compared.category ?? '',
      tags: Array.isArray(compared.tags) ? compared.tags : [],
      coverImage: compared.coverImage ?? '',
      customPublishedAt: compared.customPublishedAt ?? null,
    } satisfies PostContent
  }, [compared])
  const normalizedBaseline = useMemo(() => {
    if (!baselinePanelProps) return null
    const parsed = postContentSchema.safeParse(baselinePanelProps)
    if (parsed.success) return parsed.data
    return {
      title: baselinePanelProps.title ?? '',
      description: baselinePanelProps.description ?? '',
      body: baselinePanelProps.body ?? '',
      category: baselinePanelProps.category ?? '',
      tags: Array.isArray(baselinePanelProps.tags) ? baselinePanelProps.tags : [],
      coverImage: baselinePanelProps.coverImage ?? '',
      customPublishedAt: baselinePanelProps.customPublishedAt ?? null,
    } satisfies PostContent
  }, [baselinePanelProps])
  const same = normalizedBaseline
    ? samePostContent(normalizedBaseline, normalizedCompared)
    : false

  return (
    <section aria-label={t.posts.comparisonSectionLabel} className="@container space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-medium">{t.posts.publishedComparisonTitle}</h3>
          {baselineSummary ? (
            <p className="text-xs text-muted-foreground">{baselineSummary}</p>
          ) : published ? (
            <p className="text-xs text-muted-foreground">
              {t.posts.publishedRevisionSummary(published.revisionId, published.publicationId)} · {formatDate(published.publishedAt, 'short')}
            </p>
          ) : (
            <p role="status" className="text-xs text-muted-foreground">
              {t.posts.notPublishedYet}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {baselinePanelProps && (
            <div
              role="group"
              aria-label={t.posts.viewModeLabel}
              className="inline-flex items-center rounded-full border border-border bg-muted/40 p-0.5"
            >
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'source' ? 'default' : 'ghost'}
                aria-pressed={viewMode === 'source'}
                onClick={() => setViewMode('source')}
                className="h-7 px-3 text-xs"
              >
                {t.posts.sourceDiffViewMode}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'diff' ? 'default' : 'ghost'}
                aria-pressed={viewMode === 'diff'}
                onClick={() => setViewMode('diff')}
                className="h-7 px-3 text-xs"
              >
                {t.posts.diffViewMode}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={viewMode === 'rendered' ? 'default' : 'ghost'}
                aria-pressed={viewMode === 'rendered'}
                onClick={() => setViewMode('rendered')}
                className="h-7 px-3 text-xs"
              >
                {t.posts.renderedViewMode}
              </Button>
            </div>
          )}
          {action}
        </div>
      </div>

      {same && (
        <p role="status" className="rounded-lg border border-border px-4 py-3 text-sm text-muted-foreground">
          {t.posts.noContentDifferences}
        </p>
      )}

      {!baselinePanelProps && <VersionPanel {...compared} />}

      {baselinePanelProps && normalizedBaseline && viewMode === 'source' && !same && (
        <div className="space-y-5">
          <MetadataDiffSection before={normalizedBaseline} after={normalizedCompared} />
          <GitHubSourceDiff
            before={normalizedBaseline.body}
            after={normalizedCompared.body}
            beforeLabel={
              baselinePanelProps.revisionId !== null
                ? `${baselinePanelProps.label} (#${baselinePanelProps.revisionId})`
                : baselinePanelProps.label
            }
            afterLabel={
              compared.revisionId !== null
                ? `${compared.label} (#${compared.revisionId})`
                : compared.label
            }
          />
        </div>
      )}

      {baselinePanelProps && normalizedBaseline && viewMode === 'diff' && !same && (
        <div className="space-y-5">
          <MetadataDiffSection before={normalizedBaseline} after={normalizedCompared} />
          <MarkdownVisualBlockDiff
            before={normalizedBaseline.body}
            after={normalizedCompared.body}
            defaultShowAllContext={defaultShowAllContext}
          />
        </div>
      )}

      {baselinePanelProps && viewMode === 'rendered' && (
        <div className="space-y-4">
          <div className="inline-flex w-full rounded-full border border-border bg-muted/40 p-0.5 @xl:hidden">
            <Button
              type="button"
              size="sm"
              variant={mobileRenderedTab === 'published' ? 'default' : 'ghost'}
              aria-pressed={mobileRenderedTab === 'published'}
              onClick={() => setMobileRenderedTab('published')}
              className="h-7 flex-1 text-xs"
            >
              {baselinePanelProps.label}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={mobileRenderedTab === 'compared' ? 'default' : 'ghost'}
              aria-pressed={mobileRenderedTab === 'compared'}
              onClick={() => setMobileRenderedTab('compared')}
              className="h-7 flex-1 text-xs"
            >
              {compared.label}
            </Button>
          </div>
          <div className="grid gap-6 @xl:grid-cols-2">
            <div className={cn('min-w-0', mobileRenderedTab !== 'published' && 'hidden @xl:block')}>
              <VersionPanel {...baselinePanelProps} />
            </div>
            <div className={cn('min-w-0', mobileRenderedTab !== 'compared' && 'hidden @xl:block')}>
              <VersionPanel {...compared} />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
