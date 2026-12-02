'use client'

import { useState } from 'react'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { computeLineDiff } from '../diff'

export type DraftBaseline = {
  title: string
  description: string
  body: string
  revisionId?: number | null
}

type DraftApprovalPreviewProps = {
  postId: string | null
  expectedRevisionId: number | null
  title: string
  description: string
  body: string
  baseline: DraftBaseline | null
}

export function DraftApprovalPreview({
  postId,
  expectedRevisionId,
  title,
  description,
  body,
  baseline,
}: DraftApprovalPreviewProps) {
  const { t } = useI18n()
  const diff = baseline ? computeLineDiff(baseline.body, body) : null
  const [explicitViewMode, setExplicitViewMode] = useState<'diff' | 'full' | null>(null)
  const viewMode = explicitViewMode ?? (diff ? 'diff' : 'full')
  const titleChanged = Boolean(baseline && baseline.title !== title)
  const descriptionChanged = Boolean(baseline && baseline.description !== description)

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
          {expectedRevisionId !== null && (
            <span>
              {t.agent.diffExpectedRevision} <code className="text-foreground">#{expectedRevisionId}</code>
            </span>
          )}
        </div>
        {diff && (
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs text-muted-foreground">
              {t.agent.diffLineStats(diff.added, diff.removed)}
            </span>
            <button
              type="button"
              onClick={() => setExplicitViewMode(viewMode === 'diff' ? 'full' : 'diff')}
              className="text-foreground underline underline-offset-4"
            >
              {viewMode === 'diff' ? t.agent.diffShowFullBody : t.agent.diffShowDiff}
            </button>
          </div>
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
        {(description || descriptionChanged) && (
          <p className="text-muted-foreground">
            {description || t.agent.diffEmptySummary}
            {descriptionChanged && (
              <span className="ml-2 opacity-80">{t.agent.diffWas(baseline?.description || t.agent.diffEmpty)}</span>
            )}
          </p>
        )}
      </div>

      {diff && viewMode === 'diff' ? (
        diff.hasChanges ? (
          <div
            aria-label={t.agent.diffPreviewLabel}
            className="max-h-56 overflow-auto rounded border bg-muted/20 font-mono text-xs"
          >
            {diff.lines.map((line, index) => (
              <div
                key={`${line.kind}-${index}`}
                className={cn(
                  'flex gap-2 px-2 py-0.5 whitespace-pre-wrap',
                  line.kind === 'add' && 'border-l-2 border-foreground/70 bg-muted/60 text-foreground',
                  line.kind === 'remove' && 'border-l-2 border-destructive/70 bg-muted/30 text-destructive line-through',
                  line.kind === 'context' && 'text-muted-foreground',
                )}
              >
                <span className="w-4 shrink-0 select-none opacity-70">
                  {line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '}
                </span>
                <span className="min-w-0 flex-1 break-words">{line.text || ' '}</span>
              </div>
            ))}
            {diff.truncated && (
              <p className="border-t px-2 py-1 text-xs text-muted-foreground">
                {t.agent.diffTruncated}
              </p>
            )}
          </div>
        ) : (
          <p className="rounded border bg-muted/20 px-2.5 py-2 text-muted-foreground">
            {t.agent.diffBodyUnchanged}
          </p>
        )
      ) : (
        <pre className="max-h-48 overflow-auto rounded border bg-muted/30 p-2 font-mono text-xs whitespace-pre-wrap text-foreground">
          {body}
        </pre>
      )}
    </div>
  )
}
