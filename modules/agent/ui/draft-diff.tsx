'use client'

import { useI18n } from '@/lib/i18n'
import { computeSemanticBlockDiff } from '@/modules/markdown/semantic-diff'
import { formatShortVersionId } from '@/modules/posts/model'

const NEW_DRAFT_PREVIEW_MAX_LINES = 8
const NEW_DRAFT_PREVIEW_MAX_CHARS = 500

function buildNewDraftExcerpt(body: string): { text: string; truncated: boolean } {
  const trimmed = body.trim()
  if (!trimmed) return { text: '', truncated: false }
  const lines = trimmed.split(/\r?\n/)
  const slicedByLines = lines.slice(0, NEW_DRAFT_PREVIEW_MAX_LINES).join('\n')
  if (lines.length > NEW_DRAFT_PREVIEW_MAX_LINES || slicedByLines.length > NEW_DRAFT_PREVIEW_MAX_CHARS) {
    return {
      text: `${slicedByLines.slice(0, NEW_DRAFT_PREVIEW_MAX_CHARS).trimEnd()}…`,
      truncated: true,
    }
  }
  return { text: trimmed, truncated: false }
}

export type DraftBaseline = {
  title: string
  date?: string | null
  body: string
  versionId?: string | null
}

type DraftApprovalPreviewProps = {
  postId: string | null
  expectedVersionId: string | null
  title: string
  body: string
  baseline: DraftBaseline | null
}

export function DraftApprovalPreview({
  postId,
  expectedVersionId,
  title,
  body,
  baseline,
}: DraftApprovalPreviewProps) {
  const { t } = useI18n()
  const blockDiff = baseline ? computeSemanticBlockDiff(baseline.body, body, 1) : null
  const newDraftExcerpt = blockDiff ? null : buildNewDraftExcerpt(body)
  const titleChanged = Boolean(baseline && baseline.title !== title)

  const addedTotal = (blockDiff?.addedBlocks ?? 0) + (blockDiff?.modifiedBlocks ?? 0)
  const removedTotal = (blockDiff?.removedBlocks ?? 0) + (blockDiff?.modifiedBlocks ?? 0)

  return (
    <div className="mt-2 space-y-2 rounded-lg border bg-background/80 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground sm:text-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium text-foreground">
            {postId ? t.agent.diffUpdateExisting : t.agent.diffCreateNew}
          </span>
          {postId && (
            <span>
              {t.agent.diffPostId} <code className="text-foreground">{postId}</code>
            </span>
          )}
          {expectedVersionId && (
            <span>
              {t.agent.diffExpectedRevision}{' '}
              <code className="text-foreground">{formatShortVersionId(expectedVersionId)}</code>
            </span>
          )}
        </div>
        {blockDiff && (
          <span className="font-mono text-xs text-muted-foreground">
            {t.agent.diffLineStats(addedTotal, removedTotal)}
          </span>
        )}
      </div>

      <div className="space-y-1">
        <p className="font-medium text-foreground">
          {title}
          {titleChanged && (
            <span className="ml-2 font-normal text-muted-foreground">
              {t.agent.diffWas(baseline?.title || t.agent.diffUntitled)}
            </span>
          )}
        </p>
      </div>

      {blockDiff ? (
        blockDiff.hasChanges ? (
          <div
            aria-label={t.agent.diffPreviewLabel}
            className="max-h-56 space-y-1.5 overflow-auto rounded border bg-muted/20 p-2 font-mono text-xs"
          >
            {blockDiff.hunks.map((hunk, index) => {
              if (hunk.kind === 'folded') {
                return (
                  <p key={hunk.id} className="px-2 py-0.5 text-muted-foreground">
                    ··· ({hunk.count})
                  </p>
                )
              }
              if (hunk.kind === 'context') {
                return (
                  <div
                    key={`ctx-${index}`}
                    className="whitespace-pre-wrap px-2 py-0.5 text-muted-foreground"
                  >
                    {hunk.block.raw}
                  </div>
                )
              }
              if (hunk.kind === 'add') {
                return (
                  <div
                    key={`add-${index}`}
                    className="flex gap-2 whitespace-pre-wrap border-l-2 border-foreground/70 bg-muted/60 px-2 py-1 text-foreground"
                  >
                    <span className="w-4 shrink-0 select-none opacity-70">+</span>
                    <span className="min-w-0 flex-1 break-words">{hunk.block.raw}</span>
                  </div>
                )
              }
              if (hunk.kind === 'remove') {
                return (
                  <div
                    key={`rm-${index}`}
                    className="flex gap-2 whitespace-pre-wrap border-l-2 border-destructive/70 bg-muted/30 px-2 py-1 text-destructive line-through"
                  >
                    <span className="w-4 shrink-0 select-none opacity-70">-</span>
                    <span className="min-w-0 flex-1 break-words">{hunk.block.raw}</span>
                  </div>
                )
              }
              if (hunk.kind === 'format') {
                return (
                  <div
                    key={`fmt-${index}`}
                    className="space-y-1 border-l-2 border-border bg-muted/25 px-2 py-1 text-muted-foreground"
                  >
                    <div className="whitespace-pre-wrap break-words">{hunk.newBlock.raw}</div>
                  </div>
                )
              }
              return (
                <div
                  key={`mod-${index}`}
                  className="space-y-1 border-l-2 border-foreground/50 bg-muted/40 px-2 py-1"
                >
                  <div className="flex gap-2 whitespace-pre-wrap text-destructive line-through">
                    <span className="w-4 shrink-0 select-none opacity-70">-</span>
                    <span className="min-w-0 flex-1 break-words">{hunk.oldBlock.raw}</span>
                  </div>
                  <div className="flex gap-2 whitespace-pre-wrap text-foreground">
                    <span className="w-4 shrink-0 select-none opacity-70">+</span>
                    <span className="min-w-0 flex-1 break-words">{hunk.newBlock.raw}</span>
                  </div>
                </div>
              )
            })}
            {blockDiff.truncated && (
              <p className="border-t px-2 py-1 text-xs text-muted-foreground">
                {t.agent.diffTruncated}
              </p>
            )}
          </div>
        ) : (
          <p className="rounded border bg-muted/20 px-2.5 py-2 text-xs text-muted-foreground">
            {t.agent.diffBodyUnchanged}
          </p>
        )
      ) : newDraftExcerpt?.text ? (
        <div className="space-y-1.5">
          <pre className="max-h-44 overflow-auto whitespace-pre-wrap rounded border bg-muted/25 p-2 font-mono text-xs text-foreground">
            {newDraftExcerpt.text}
          </pre>
          {newDraftExcerpt.truncated && (
            <p className="text-xs text-muted-foreground">
              {t.agent.diffNewDraftPreviewSummary(body.trim().length)}
            </p>
          )}
        </div>
      ) : null}
    </div>
  )
}
