'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  Code2Icon,
  MinusIcon,
  PlusIcon,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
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
import { MarkdownPreviewLoader } from '@/modules/markdown/ui/preview-loader'
import { MarkdownProse } from '@/modules/markdown/ui/prose'
import { cn } from '@/lib/utils'
import { normalizePostContent, samePostContent, type PostContent, type PostContentInput } from '../model'
import { useHistoryWorkbenchNavigation } from './history-navigation'

export type ComparedArticle = PostContentInput & {
  label: string
  versionShortId?: string | null
  detail?: string
}

export type ComparisonViewMode = 'rendered' | 'source'

type ArticleComparisonProps = {
  baseline: ComparedArticle | null
  compared: ComparedArticle
  baselineSummary?: string
  defaultViewMode?: ComparisonViewMode
  defaultFoldUnchanged?: boolean
  action?: ReactNode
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
          <ins key={index} className="rounded-sm bg-diff-add/15 px-0.5 text-diff-add no-underline">
            {span.text}
          </ins>
        )
      })}
    </>
  )
}

function UnifiedLinesBlock({ lines }: { lines: readonly DiffLine[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border/70 bg-background font-mono text-xs leading-5">
      {lines.map((line, idx) => (
        <div
          key={idx}
          className={cn(
            'flex gap-2 px-3 py-0.5 whitespace-pre-wrap break-words',
            line.kind === 'add' && 'bg-diff-add/12 text-foreground',
            line.kind === 'remove' && 'bg-destructive/12 text-foreground',
          )}
        >
          <span className="w-4 shrink-0 select-none text-muted-foreground">
            {line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '}
          </span>
          <span className="min-w-0 flex-1">{line.text || ' '}</span>
        </div>
      ))}
    </div>
  )
}

function SplitDiffTable({ rows }: { rows: readonly SplitDiffRow[] }) {
  return (
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full table-fixed border-collapse font-mono text-xs leading-5">
        <tbody>
          {rows.map((row, idx) => (
            <tr key={idx} className="border-b border-border/40 last:border-b-0">
              <td className="w-10 select-none border-r border-border/50 px-2 py-0.5 text-right text-muted-foreground tabular-nums">
                {row.leftLine ?? ''}
              </td>
              <td
                className={cn(
                  'w-1/2 border-r border-border/60 px-2.5 py-0.5 whitespace-pre-wrap break-words',
                  row.leftKind === 'remove' && 'bg-destructive/12',
                  row.leftKind === 'empty' && 'bg-muted/25',
                )}
              >
                {row.leftKind === 'remove' ? `- ${row.leftText ?? ''}` : row.leftText ?? ''}
              </td>
              <td className="w-10 select-none border-r border-border/50 px-2 py-0.5 text-right text-muted-foreground tabular-nums">
                {row.rightLine ?? ''}
              </td>
              <td
                className={cn(
                  'w-1/2 px-2.5 py-0.5 whitespace-pre-wrap break-words',
                  row.rightKind === 'add' && 'bg-diff-add/12',
                  row.rightKind === 'empty' && 'bg-muted/25',
                )}
              >
                {row.rightKind === 'add' ? `+ ${row.rightText ?? ''}` : row.rightText ?? ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** GitHub 风格源码 Diff（桌面双栏 / 移动单栏，支持未变更上下文折叠）。 */
export function GitHubSourceDiff({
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
  const [expandedFolds, setExpandedFolds] = useState<ReadonlySet<string>>(() => new Set())
  const diff = useMemo(
    () => computeGitHubSourceDiff(before, after, defaultShowAllContext ? 9999 : compact ? 2 : 3),
    [after, before, compact, defaultShowAllContext],
  )

  if (!diff.hasChanges) {
    return <p className="text-sm text-muted-foreground">{t.posts.noContentDifferences}</p>
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="font-mono text-diff-add">+{diff.addedLines}</span>
        <span className="font-mono text-destructive">-{diff.removedLines}</span>
      </div>
      <div className="overflow-hidden rounded-xl border border-border">
        {diff.hunks.map(hunk => {
          if (hunk.kind === 'folded') {
            const open = expandedFolds.has(hunk.id)
            if (!open) {
              return (
                <button
                  key={hunk.id}
                  type="button"
                  onClick={() => setExpandedFolds(prev => new Set(prev).add(hunk.id))}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 border-y border-border/60 bg-muted/40 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                  <span>{t.posts.diffFoldedLines(hunk.count)}</span>
                </button>
              )
            }
            return (
              <div key={hunk.id} className="border-y border-border/60">
                <SplitDiffTable rows={hunk.rows} />
                <div className="md:hidden">
                  <UnifiedLinesBlock lines={hunk.unifiedLines} />
                </div>
              </div>
            )
          }

          return (
            <div key={hunk.id} data-diff-hunk={hunk.hunkIndex} className="border-b border-border/60 last:border-b-0">
              {compact ? (
                <UnifiedLinesBlock lines={hunk.unifiedLines} />
              ) : (
                <>
                  <SplitDiffTable rows={hunk.rows} />
                  <div className="md:hidden">
                    <UnifiedLinesBlock lines={hunk.unifiedLines} />
                  </div>
                </>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function BlockSourceToggle({
  open,
  onToggle,
}: {
  open: boolean
  onToggle: () => void
}) {
  const { t } = useI18n()
  return (
    <Button type="button" variant="quiet" size="text" onClick={onToggle} className="text-xs">
      <Code2Icon className="size-3.5" aria-hidden="true" />
      <span>{open ? t.posts.diffHideBlockSource : t.posts.diffShowBlockSource}</span>
    </Button>
  )
}

function DiffBlockRow({ entry }: { entry: BlockDiffEntry }) {
  const { t } = useI18n()
  const [showSource, setShowSource] = useState(false)

  if (entry.kind === 'context') {
    return (
      <div className="px-3 py-1">
        <MarkdownProse className="max-w-none">
          <MarkdownPreviewLoader source={entry.block.raw} />
        </MarkdownProse>
      </div>
    )
  }

  if (entry.kind === 'format') {
    return (
      <div className="space-y-2 rounded-r-lg border-l-2 border-border bg-muted/25 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground">
            {t.posts.diffFormatOnlyBadge}
          </Badge>
          <BlockSourceToggle open={showSource} onToggle={() => setShowSource(prev => !prev)} />
        </div>
        <MarkdownProse className="max-w-none">
          <MarkdownPreviewLoader source={entry.newBlock.raw} />
        </MarkdownProse>
        {showSource && <GitHubSourceDiff before={entry.oldBlock.raw} after={entry.newBlock.raw} compact defaultShowAllContext />}
      </div>
    )
  }

  if (entry.kind === 'remove') {
    return (
      <div className="space-y-2 rounded-r-lg border-l-2 border-destructive/80 bg-destructive/8 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-[11px] font-medium text-destructive">
            <MinusIcon className="size-3" aria-hidden="true" />
            {t.posts.diffBlockRemoved}
          </span>
          <BlockSourceToggle open={showSource} onToggle={() => setShowSource(prev => !prev)} />
        </div>
        <MarkdownProse className="max-w-none opacity-85">
          <MarkdownPreviewLoader source={entry.block.raw} />
        </MarkdownProse>
        {showSource && <GitHubSourceDiff before={entry.block.raw} after="" compact defaultShowAllContext />}
      </div>
    )
  }

  if (entry.kind === 'add') {
    return (
      <div className="space-y-2 rounded-r-lg border-l-2 border-diff-add bg-diff-add/10 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-diff-add/15 px-2 py-0.5 text-[11px] font-medium text-diff-add">
            <PlusIcon className="size-3" aria-hidden="true" />
            {t.posts.diffBlockAdded}
          </span>
          <BlockSourceToggle open={showSource} onToggle={() => setShowSource(prev => !prev)} />
        </div>
        <MarkdownProse className="max-w-none">
          <MarkdownPreviewLoader source={entry.block.raw} />
        </MarkdownProse>
        {showSource && <GitHubSourceDiff before="" after={entry.block.raw} compact defaultShowAllContext />}
      </div>
    )
  }

  const levelChanged =
    entry.oldBlock.kind === 'heading' &&
    entry.newBlock.kind === 'heading' &&
    entry.oldBlock.level !== entry.newBlock.level

  return (
    <div className="space-y-2 rounded-r-lg border-l-2 border-foreground/45 bg-muted/35 px-3.5 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
          <span>~ {t.posts.diffBlockModified}</span>
          {levelChanged && (
            <span className="font-mono">
              H{entry.oldBlock.level} → H{entry.newBlock.level}
            </span>
          )}
        </div>
        <BlockSourceToggle open={showSource} onToggle={() => setShowSource(prev => !prev)} />
      </div>
      <MarkdownProse className="max-w-none">
        {entry.newBlock.kind === 'paragraph' ||
        entry.newBlock.kind === 'heading' ||
        entry.newBlock.kind === 'blockquote' ? (
          <p className="my-0 whitespace-pre-wrap leading-relaxed">
            <InlineWordDiff spans={entry.wordDiff} />
          </p>
        ) : (
          <MarkdownPreviewLoader source={entry.newBlock.raw} />
        )}
      </MarkdownProse>
      {showSource && (
        <GitHubSourceDiff
          before={entry.oldBlock.raw}
          after={entry.newBlock.raw}
          compact
          defaultShowAllContext
        />
      )}
    </div>
  )
}

/** 块级渲染差异对照：保留正文渲染状态，任意变化块可独立展开源码 Diff。 */
export function MarkdownVisualBlockDiff({
  before,
  after,
  defaultShowAllContext = false,
}: {
  before: string
  after: string
  defaultShowAllContext?: boolean
}) {
  const { t } = useI18n()
  const [showAllContext, setShowAllContext] = useState(defaultShowAllContext)
  const [expandedFolds, setExpandedFolds] = useState<ReadonlySet<string>>(() => new Set())

  const diff = useMemo(
    () => computeSemanticBlockDiff(before, after, showAllContext ? 9999 : 1),
    [after, before, showAllContext],
  )

  const formatOnlyCount = diff.formatOnlyBlocks ?? 0
  if (!diff.hasChanges && formatOnlyCount === 0) {
    return <p className="text-sm text-muted-foreground">{t.posts.noContentDifferences}</p>
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-3">
          {diff.addedBlocks > 0 && <span className="text-diff-add">+{diff.addedBlocks}</span>}
          {diff.removedBlocks > 0 && <span className="text-destructive">-{diff.removedBlocks}</span>}
          {diff.modifiedBlocks > 0 && <span>~{diff.modifiedBlocks}</span>}
          {formatOnlyCount > 0 && <span>{t.posts.diffFormatOnlyNotice(formatOnlyCount)}</span>}
        </div>
        <Button
          type="button"
          variant="quiet"
          size="text"
          onClick={() => {
            setShowAllContext(prev => !prev)
            setExpandedFolds(new Set())
          }}
          className="text-xs"
        >
          {showAllContext ? t.posts.diffFoldUnchangedContext : t.posts.diffShowFullContext}
        </Button>
      </div>

      <div className="space-y-2.5">
        {diff.hunks.map((hunk, index) => {
          if (hunk.kind === 'folded') {
            const open = expandedFolds.has(hunk.id)
            if (!open) {
              return (
                <button
                  key={hunk.id}
                  type="button"
                  onClick={() => setExpandedFolds(prev => new Set(prev).add(hunk.id))}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-dashed border-border bg-muted/30 py-2 text-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                >
                  <ChevronDownIcon className="size-3.5" aria-hidden="true" />
                  <span>{t.posts.diffFoldedBlocks(hunk.count)}</span>
                </button>
              )
            }
            return (
              <div key={hunk.id} className="space-y-2">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedFolds(prev => {
                      const next = new Set(prev)
                      next.delete(hunk.id)
                      return next
                    })
                  }
                  className="flex w-full cursor-pointer items-center justify-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  <ChevronUpIcon className="size-3.5" aria-hidden="true" />
                  <span>{t.posts.diffCollapseFolded}</span>
                </button>
                {hunk.blocks.map((block: MarkdownBlock, blockIdx: number) => (
                  <DiffBlockRow key={`${hunk.id}-${blockIdx}`} entry={{ kind: 'context', block }} />
                ))}
              </div>
            )
          }

          return <DiffBlockRow key={`entry-${index}`} entry={hunk} />
        })}
      </div>
    </div>
  )
}

function MetadataDiffPanel({ before, after }: { before: PostContent; after: PostContent }) {
  const { t } = useI18n()
  const rows: Array<{ label: string; oldVal: string; newVal: string }> = []
  if (before.title !== after.title) {
    rows.push({ label: t.editor.titleLabel, oldVal: before.title, newVal: after.title })
  }
  if ((before.date ?? '') !== (after.date ?? '')) {
    rows.push({ label: t.posts.dateLabel, oldVal: before.date ?? '—', newVal: after.date ?? '—' })
  }
  if (before.category !== after.category) {
    rows.push({ label: t.posts.categoryLabel, oldVal: before.category || '—', newVal: after.category || '—' })
  }
  const oldTags = before.tags.join(', ')
  const newTags = after.tags.join(', ')
  if (oldTags !== newTags) {
    rows.push({ label: t.posts.tagsLabel, oldVal: oldTags || '—', newVal: newTags || '—' })
  }
  if (before.coverImage !== after.coverImage) {
    rows.push({ label: t.posts.coverImageLabel, oldVal: before.coverImage || '—', newVal: after.coverImage || '—' })
  }
  if (rows.length === 0) return null

  return (
    <div className="rounded-xl border border-border bg-muted/20 p-3.5 text-sm">
      <div className="space-y-2">
        {rows.map(row => (
          <div key={row.label} className="grid gap-1 sm:grid-cols-[7rem_1fr]">
            <span className="text-xs font-medium text-muted-foreground">{row.label}</span>
            <span className="min-w-0 break-words text-xs">
              <InlineWordDiff spans={computeWordDiff(row.oldVal, row.newVal)} />
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** 全站统一文章差异对比：支持渲染块级对照（逐块展开源码）与全文源码 Diff，遵守用户默认偏好。 */
export function MarkdownComparison({
  baseline,
  compared,
  baselineSummary,
  defaultViewMode = 'rendered',
  defaultFoldUnchanged = true,
  action,
}: ArticleComparisonProps) {
  const { t } = useI18n()
  const [viewMode, setViewMode] = useState<ComparisonViewMode>(defaultViewMode)
  const workbenchNav = useHistoryWorkbenchNavigation()
  const [activeHunk, setActiveHunk] = useState(-1)

  const beforeContent = useMemo(
    () => (baseline ? normalizePostContent(baseline) : null),
    [baseline],
  )
  const afterContent = useMemo(() => normalizePostContent(compared), [compared])

  const identical = beforeContent !== null && samePostContent(beforeContent, afterContent)
  const sourceDiff = useMemo(
    () => (beforeContent ? computeGitHubSourceDiff(beforeContent.body, afterContent.body) : null),
    [afterContent.body, beforeContent],
  )
  const changeHunksCount = useMemo(
    () => sourceDiff?.hunks.filter(h => h.kind === 'change').length ?? 0,
    [sourceDiff],
  )

  useEffect(() => {
    workbenchNav?.reportSummary({ activeIndex: activeHunk, totalHunks: changeHunksCount })
  }, [activeHunk, changeHunksCount, workbenchNav])

  function jumpToHunk(targetIndex: number) {
    if (changeHunksCount === 0) return
    const clamped = Math.max(0, Math.min(targetIndex, changeHunksCount - 1))
    setActiveHunk(clamped)
    const el = document.querySelector(`[data-diff-hunk="${clamped}"]`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <section aria-label={t.posts.diffTargetLabel} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 pb-3">
        <div className="space-y-0.5">
          {baselineSummary && <p className="text-xs text-muted-foreground">{baselineSummary}</p>}
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {baseline && (
              <span>
                {baseline.label}
                {baseline.versionShortId ? ` (${baseline.versionShortId})` : ''}
              </span>
            )}
            {baseline && <span aria-hidden="true">→</span>}
            <span className="font-medium text-foreground">
              {compared.label}
              {compared.versionShortId ? ` (${compared.versionShortId})` : ''}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {viewMode === 'source' && changeHunksCount > 0 && (
            <div className="hidden items-center gap-1 md:inline-flex">
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                aria-label={t.posts.diffPrev}
                onClick={() => jumpToHunk(activeHunk <= 0 ? changeHunksCount - 1 : activeHunk - 1)}
              >
                <ArrowUpIcon className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant="outline"
                aria-label={t.posts.diffNext}
                onClick={() => jumpToHunk(activeHunk >= changeHunksCount - 1 ? 0 : activeHunk + 1)}
              >
                <ArrowDownIcon className="size-3.5" />
              </Button>
            </div>
          )}

          {beforeContent && (
            <ToggleGroup
              type="single"
              value={viewMode}
              onValueChange={next => {
                if (next === 'rendered' || next === 'source') setViewMode(next)
              }}
              variant="outline"
              size="sm"
            >
              <ToggleGroupItem value="rendered">{t.posts.diffVisualMode}</ToggleGroupItem>
              <ToggleGroupItem value="source">{t.posts.diffSourceMode}</ToggleGroupItem>
            </ToggleGroup>
          )}
          {action}
        </div>
      </div>

      {!beforeContent ? (
        <MarkdownProse className="max-w-none">
          <MarkdownPreviewLoader source={afterContent.body} />
        </MarkdownProse>
      ) : identical ? (
        <p className="text-sm text-muted-foreground">{t.posts.noContentDifferences}</p>
      ) : (
        <div className="space-y-4">
          <MetadataDiffPanel before={beforeContent} after={afterContent} />
          {viewMode === 'source' ? (
            <GitHubSourceDiff
              before={beforeContent.body}
              after={afterContent.body}
              defaultShowAllContext={!defaultFoldUnchanged}
            />
          ) : (
            <MarkdownVisualBlockDiff
              before={beforeContent.body}
              after={afterContent.body}
              defaultShowAllContext={!defaultFoldUnchanged}
            />
          )}
        </div>
      )}
    </section>
  )
}
