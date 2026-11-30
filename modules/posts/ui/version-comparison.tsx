'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { ChevronDownIcon, ChevronUpIcon, MinusIcon, PlusIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useI18n } from '@/lib/i18n'
import {
  computeMarkdownBlockDiff,
  computeWordDiff,
  type BlockDiffEntry,
  type MarkdownBlock,
  type TextSpanDiff,
} from '@/lib/text-diff'
import { cn } from '@/lib/utils'
import {
  postContentSchema,
  samePostContent,
  type PostContent,
  type PostContentInput,
  type PublishedPost,
} from '../model'
import { MarkdownPreviewLoader } from '@/modules/markdown/ui/preview-loader'
import { MarkdownProse } from '@/modules/markdown/ui/prose'

type ComparedVersion = PostContentInput & {
  label: string
  revisionId: number | null
  detail?: string
}

type MarkdownComparisonProps = {
  published: PublishedPost | null
  compared: ComparedVersion
  /** 针对整个对照的操作，排在标题右侧。 */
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
      <div className="px-3 py-1 opacity-75">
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
 * 视觉块级 Markdown Diff 视图：按块识别增删改，段落与标题内高亮词/字符级变化，未变更上下文自动折叠。
 */
export function MarkdownVisualBlockDiff({
  before,
  after,
  compact = false,
}: {
  before: string
  after: string
  compact?: boolean
}) {
  const { t } = useI18n()
  const [expandedFoldIds, setExpandedFoldIds] = useState<string[]>([])

  const diff = useMemo(() => computeMarkdownBlockDiff(before, after, 1), [before, after])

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

  return (
    <div className={cn('space-y-3', compact && 'text-sm')}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="font-mono">
          {t.posts.diffSummaryCounts(diff.addedBlocks, diff.removedBlocks, diff.modifiedBlocks)}
        </span>
      </div>

      <div className="space-y-3">
        {diff.hunks.map((hunk, index) => {
          if (hunk.kind !== 'folded') {
            return <DiffBlockRow key={`entry-${index}`} entry={hunk} />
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
            <dt className="text-xs font-medium text-muted-foreground pt-0.5">{row.label}</dt>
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
 * - 默认采用视觉块级 Diff，折叠未变更正文并高亮元信息与正文块变化；
 * - 支持一键切换回「成文对照」模式（宽屏双栏并排，窄屏单栏标签页切换，避免长页面双倍堆叠）。
 */
export function MarkdownComparison({ published, compared, action }: MarkdownComparisonProps) {
  const { t, formatDate } = useI18n()
  const [viewMode, setViewMode] = useState<'diff' | 'rendered'>('diff')
  const [mobileRenderedTab, setMobileRenderedTab] = useState<'published' | 'compared'>('compared')

  const normalizedCompared = useMemo(() => postContentSchema.parse(compared), [compared])
  const normalizedPublished = useMemo(
    () => (published ? postContentSchema.parse(published) : null),
    [published],
  )
  const same = normalizedPublished
    ? samePostContent(normalizedPublished, normalizedCompared)
    : false

  const publishedPanelProps: ComparedVersion | null = published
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
    : null

  return (
    <section aria-label={t.posts.comparisonSectionLabel} className="@container space-y-6">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div className="space-y-1">
          <h3 className="font-medium">{t.posts.publishedComparisonTitle}</h3>
          {published ? (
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
          {published && (
            <div
              role="group"
              aria-label={t.posts.viewModeLabel}
              className="inline-flex items-center rounded-full border border-border bg-muted/40 p-0.5"
            >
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

      {!published && <VersionPanel {...compared} />}

      {published && normalizedPublished && viewMode === 'diff' && !same && (
        <div className="space-y-5">
          <MetadataDiffSection before={normalizedPublished} after={normalizedCompared} />
          <MarkdownVisualBlockDiff
            before={normalizedPublished.body}
            after={normalizedCompared.body}
          />
        </div>
      )}

      {published && publishedPanelProps && viewMode === 'rendered' && (
        <div className="space-y-4">
          <div className="inline-flex w-full rounded-full border border-border bg-muted/40 p-0.5 @3xl:hidden">
            <Button
              type="button"
              size="sm"
              variant={mobileRenderedTab === 'published' ? 'default' : 'ghost'}
              aria-pressed={mobileRenderedTab === 'published'}
              onClick={() => setMobileRenderedTab('published')}
              className="h-7 flex-1 text-xs"
            >
              {publishedPanelProps.label}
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
          <div className="grid gap-6 @3xl:grid-cols-2">
            <div className={cn('min-w-0', mobileRenderedTab !== 'published' && 'hidden @3xl:block')}>
              <VersionPanel {...publishedPanelProps} />
            </div>
            <div className={cn('min-w-0', mobileRenderedTab !== 'compared' && 'hidden @3xl:block')}>
              <VersionPanel {...compared} />
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
