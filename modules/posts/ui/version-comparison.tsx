'use client'

import type { ReactNode } from 'react'
import { useI18n } from '@/lib/i18n'
import { cn } from '@/lib/utils'
import { postContentSchema, samePostContent, type PostContentInput, type PublishedPost } from '../model'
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

export function MarkdownComparison({ published, compared, action }: MarkdownComparisonProps) {
  const { t } = useI18n()
  const normalizedCompared = postContentSchema.safeParse(compared)
  const identical =
    published !== null &&
    normalizedCompared.success &&
    samePostContent(published, normalizedCompared.data)

  return (
    <section aria-label={t.posts.comparisonSectionLabel} className="@container space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="space-y-1">
          <h2 className="text-lg font-medium">{t.posts.publishedComparisonTitle}</h2>
          {published ? (
            <p className="text-sm text-muted-foreground">
              {t.posts.publishedRevisionSummary(published.revisionId, published.publicationId)}
            </p>
          ) : (
            <p role="status" className="text-sm text-muted-foreground">
              {t.posts.notPublishedYet}
            </p>
          )}
          {identical && <p role="status" className="text-sm">{t.posts.noContentDifferences}</p>}
        </div>
        {action}
      </header>
      {/* 两个版本在所在的栏够宽时并排。只有一个版本时保持阅读宽度。 */}
      <div className={cn('grid gap-4', published ? '@3xl:grid-cols-2' : 'max-w-2xl')}>
        {published && (
          <VersionPanel
            label={t.posts.publishedVersionLabel}
            revisionId={published.revisionId}
            detail={t.posts.publicationLabel(published.publicationId)}
            title={published.title}
            description={published.description}
            body={published.body}
            category={published.category}
            tags={published.tags}
            coverImage={published.coverImage}
            customPublishedAt={published.customPublishedAt}
          />
        )}
        <VersionPanel {...compared} />
      </div>
    </section>
  )
}
