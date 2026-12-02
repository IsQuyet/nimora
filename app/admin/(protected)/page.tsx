import Link from 'next/link'
import { BookOpenIcon, FilePlusIcon, MessageSquareIcon, Settings2Icon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import { getAdminOverviewData } from '@/modules/agent/server/overview'
import { AdminOverviewPanels, type OverviewSummaryCard } from '@/modules/site/ui/admin-overview-panels'

export default async function AdminOverviewPage() {
  const [{ posts, galleryItems, mediaCount, pendingCommentCount = 0, storageSettings, agentSettings }, locale] =
    await Promise.all([getAdminOverviewData(), getRequestLocale()])
  const t = getMessages(locale)

  const publishedPostCount = posts.filter(post => post.status !== 'draft').length
  const pendingDraftCount = posts.filter(post => post.status !== 'published').length
  const publishedGalleryCount = galleryItems.filter(item => item.status === 'published').length
  const enabledModels = agentSettings.models.filter(model => model.enabled)
  const defaultModel = enabledModels.find(model => model.isDefault) ?? enabledModels[0] ?? null

  const cards: OverviewSummaryCard[] = [
    {
      id: 'posts',
      href: routes.admin.posts,
      label: t.admin.posts,
      value: String(posts.length),
      detail: t.admin.overviewPostsDetail(publishedPostCount, pendingDraftCount),
      largeValue: true,
    },
    {
      id: 'media',
      href: routes.admin.media,
      label: t.admin.mediaAndGallery,
      value: String(mediaCount),
      detail: t.admin.overviewMediaDetail(galleryItems.length, publishedGalleryCount),
      largeValue: true,
    },
    {
      id: 'storage',
      href: routes.admin.settingsStorage,
      label: t.admin.overviewStorageTitle,
      value:
        storageSettings.activeMode === 's3'
          ? `S3 / R2 (${storageSettings.bucket})`
          : storageSettings.activeMode === 'local'
            ? t.admin.overviewStorageLocal
            : t.admin.overviewStorageNotConfigured,
      detail: t.admin.overviewStorageDetail(storageSettings.deployMode),
    },
    {
      id: 'agent',
      href: routes.admin.settingsAgent,
      label: t.admin.overviewAgentTitle,
      value: defaultModel ? defaultModel.label : t.admin.overviewStorageNotConfigured,
      detail: t.admin.overviewAgentDetail(agentSettings.providers.length, enabledModels.length),
    },
  ]

  return (
    <Canvas>
      <main className="space-y-8">
        <PageHeader
          title={t.admin.overview}
          description={<p>{t.admin.overviewDesc}</p>}
          actions={
            <>
              <MagneticButton asChild variant="default">
                <Link href={routes.admin.newPost}>
                  <FilePlusIcon aria-hidden="true" />
                  <span>{t.admin.newDraft}</span>
                </Link>
              </MagneticButton>
              <MagneticButton asChild variant="outline">
                <Link href={routes.admin.comments}>
                  <MessageSquareIcon aria-hidden="true" />
                  <span>
                    {t.admin.comments}
                    {pendingCommentCount > 0 ? ` (${pendingCommentCount})` : ''}
                  </span>
                </Link>
              </MagneticButton>
              <MagneticButton asChild variant="outline">
                <Link href={routes.admin.settingsSite}>
                  <Settings2Icon aria-hidden="true" />
                  <span>{t.admin.settings}</span>
                </Link>
              </MagneticButton>
              <MagneticButton asChild variant="outline">
                <Link href={routes.admin.guide}>
                  <BookOpenIcon aria-hidden="true" />
                  <span>{t.admin.guide}</span>
                </Link>
              </MagneticButton>
            </>
          }
        />

        <AdminOverviewPanels
          cards={cards}
          recentPosts={posts.slice(0, 5).map(post => ({
            id: post.id,
            title: post.title,
            updatedAt: post.updatedAt,
          }))}
          recentRuns={agentSettings.recentRuns.slice(0, 5).map(run => ({
            id: run.id,
            model: run.model,
            stepCount: run.stepCount,
            totalTokens: run.inputTokens + run.outputTokens,
          }))}
          locale={locale}
        />
      </main>
    </Canvas>
  )
}
