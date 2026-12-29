import Link from 'next/link'
import { FilePlusIcon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { getMessages } from '@/lib/i18n'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { getAgentPublicPolicy } from '@/modules/agent-policy/server/store'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { getAdminOverviewData } from '@/modules/system/server/overview'
import {
  AdminOverviewPanels,
  type OverviewMetricCard,
  type OverviewStatusCard,
} from '@/modules/system/ui/admin-overview-panels'

export default async function AdminOverviewPage() {
  // 顺序读取以兼容 PGlite 单连接串行约束
  const overview = await getAdminOverviewData()
  const publicPolicy = await withDatabase(database => getAgentPublicPolicy(database))
  const locale = await getRequestLocale()
  const t = getMessages(locale)

  const {
    posts,
    galleryItems,
    mediaCount,
    totalCommentCount,
    pendingCommentCount,
    userCount,
    storageSettings,
    systemSecurity,
    providers,
    models,
    recentRuns,
  } = overview

  const publishedPostCount = posts.filter(post => post.visibility === 'public').length
  const privatePostCount = posts.filter(post => post.visibility === 'private').length
  const publishedGalleryCount = galleryItems.filter(item => item.status === 'published').length
  const enabledModels = models.filter(model => model.enabled)
  const defaultModel = enabledModels.find(model => model.isDefault) ?? enabledModels[0] ?? null

  const metricCards: OverviewMetricCard[] = [
    {
      id: 'posts',
      href: routes.admin.posts,
      label: t.admin.posts,
      value: String(posts.length),
      detail: t.admin.overviewPostsDetail(publishedPostCount, privatePostCount),
    },
    {
      id: 'media',
      href: routes.admin.media,
      label: t.admin.mediaAndGallery,
      value: String(mediaCount),
      detail: t.admin.overviewMediaDetail(galleryItems.length, publishedGalleryCount),
    },
    {
      id: 'comments',
      href: routes.admin.comments,
      label: t.admin.comments,
      value: String(totalCommentCount),
      detail: t.admin.overviewCommentsDetail(pendingCommentCount),
      badge:
        pendingCommentCount > 0 ? t.admin.overviewPendingBadge(pendingCommentCount) : undefined,
    },
  ]

  const storageConfigured = storageSettings.activeMode !== 'unconfigured'
  const agentStatusBadge = publicPolicy.trippedAt
    ? { label: t.admin.overviewAgentTripped, tone: 'warn' as const }
    : publicPolicy.publicChatEnabled
      ? { label: t.admin.overviewAgentPublicOn, tone: 'ok' as const }
      : { label: t.admin.overviewAgentAdminOnly, tone: 'neutral' as const }

  const statusCards: OverviewStatusCard[] = [
    {
      id: 'storage',
      href: routes.admin.settingsSystem,
      label: t.admin.overviewStorageTitle,
      value:
        storageSettings.activeMode === 's3'
          ? `S3 / R2 (${storageSettings.bucket})`
          : storageSettings.activeMode === 'local'
            ? t.admin.overviewStorageLocal
            : t.admin.overviewStorageNotConfigured,
      detail: t.admin.overviewStorageDetail(systemSecurity.providerLabel),
      statusBadge: storageConfigured
        ? { label: t.common.enabled, tone: 'ok' }
        : { label: t.admin.overviewStorageNotConfigured, tone: 'warn' },
    },
    {
      id: 'agent',
      href: routes.admin.settingsAgent,
      label: t.admin.overviewAgentTitle,
      value: defaultModel ? defaultModel.label : t.admin.overviewStorageNotConfigured,
      detail: t.admin.overviewAgentDetail(providers.length, enabledModels.length),
      statusBadge: agentStatusBadge,
    },
    {
      id: 'runtime',
      href: routes.admin.settingsAccess,
      label: t.admin.overviewRuntimeTitle,
      value: t.admin.overviewRuntimeUsers(userCount),
      detail: t.admin.overviewRuntimeDetail(
        systemSecurity.deployMode,
        systemSecurity.providerLabel,
      ),
      statusBadge: systemSecurity.encryptionReady
        ? { label: t.admin.overviewKeyReady, tone: 'ok' }
        : { label: t.admin.overviewKeyMissing, tone: 'warn' },
    },
  ]

  return (
    <Canvas>
      <main className="space-y-8">
        <PageHeader
          title={t.admin.overview}
          description={<p>{t.admin.overviewDesc}</p>}
          actions={
            <Button asChild variant="default">
              <Link href={routes.admin.newPost}>
                <FilePlusIcon aria-hidden="true" />
                <span>{t.admin.newDraft}</span>
              </Link>
            </Button>
          }
        />

        <AdminOverviewPanels
          metricCards={metricCards}
          statusCards={statusCards}
          recentPosts={posts.slice(0, 5).map(post => ({
            id: post.id,
            title: post.title,
            visibility: post.visibility,
            updatedAt: post.updatedAt,
          }))}
          recentRuns={recentRuns.slice(0, 5).map(run => ({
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
