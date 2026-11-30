import Link from 'next/link'
import { BookOpenIcon, FilePlusIcon, MessageSquareIcon, Settings2Icon } from 'lucide-react'
import { Canvas } from '@/components/layout/canvas'
import { PageHeader } from '@/components/layout/page-header'
import { MagneticButton } from '@/components/motion/magnetic-button'
import { Button } from '@/components/ui/button'
import { formatDate, getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/lib/i18n/server'
import { routes } from '@/lib/routes'
import { getAdminOverviewData } from '@/modules/agent/server/overview'

export default async function AdminOverviewPage() {
  const [{ posts, galleryItems, mediaCount, storageSettings, agentSettings }, locale] =
    await Promise.all([getAdminOverviewData(), getRequestLocale()])
  const t = getMessages(locale)

  const publishedPostCount = posts.filter(post => post.status !== 'draft').length
  const pendingDraftCount = posts.filter(post => post.status !== 'published').length
  const publishedGalleryCount = galleryItems.filter(item => item.status === 'published').length
  const enabledModels = agentSettings.models.filter(model => model.enabled)
  const defaultModel = enabledModels.find(model => model.isDefault) ?? enabledModels[0] ?? null

  return (
    <Canvas>
      <main className="space-y-8">
        <PageHeader
          title={t.admin.overview}
          description={<p>Content inventory, storage &amp; AI readiness, and recent workspace activity.</p>}
          actions={
            <>
              <MagneticButton asChild variant="default">
                <Link href={routes.admin.newPost}>
                  <FilePlusIcon aria-hidden="true" />
                  <span>{t.admin.newDraft}</span>
                </Link>
              </MagneticButton>
              <Button asChild variant="outline">
                <Link href={routes.admin.comments}>
                  <MessageSquareIcon aria-hidden="true" />
                  <span>{t.admin.comments}</span>
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href={routes.admin.settingsSite}>
                  <Settings2Icon aria-hidden="true" />
                  <span>{t.admin.settings}</span>
                </Link>
              </Button>
              <Button asChild variant="ghost">
                <Link href={routes.admin.guide}>
                  <BookOpenIcon aria-hidden="true" />
                  <span>{t.admin.guide}</span>
                </Link>
              </Button>
            </>
          }
        />

        {/* 核心数据统计 */}
        <section aria-label="Content summary" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Link
            href={routes.admin.posts}
            className="rounded-2xl border p-4 transition-colors hover:bg-muted/30"
          >
            <p className="text-sm text-muted-foreground">{t.admin.posts}</p>
            <p className="mt-1 text-2xl font-semibold">{posts.length}</p>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              {publishedPostCount} published · {pendingDraftCount} with draft changes
            </p>
          </Link>

          <Link
            href={routes.admin.media}
            className="rounded-2xl border p-4 transition-colors hover:bg-muted/30"
          >
            <p className="text-sm text-muted-foreground">Media &amp; Gallery</p>
            <p className="mt-1 text-2xl font-semibold">{mediaCount}</p>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              {galleryItems.length} gallery entries ({publishedGalleryCount} published)
            </p>
          </Link>

          <Link
            href={routes.admin.settingsStorage}
            className="rounded-2xl border p-4 transition-colors hover:bg-muted/30"
          >
            <p className="text-sm text-muted-foreground">Media storage</p>
            <p className="mt-1 text-base font-medium">
              {storageSettings.activeMode === 's3'
                ? `S3 / R2 (${storageSettings.bucket})`
                : storageSettings.activeMode === 'local'
                  ? 'Local disk'
                  : 'Not configured'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              Mode: {storageSettings.deployMode} · Configure in Settings
            </p>
          </Link>

          <Link
            href={routes.admin.settingsAgent}
            className="rounded-2xl border p-4 transition-colors hover:bg-muted/30"
          >
            <p className="text-sm text-muted-foreground">AI Assistant</p>
            <p className="mt-1 truncate text-base font-medium">
              {defaultModel ? defaultModel.label : 'Not configured'}
            </p>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
              {agentSettings.providers.length} providers · {enabledModels.length} enabled models
            </p>
          </Link>
        </section>

        {/* 最近文章与 Agent 运行摘要 */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="space-y-3 rounded-2xl border p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-medium">Recent posts</h2>
              <Link
                href={routes.admin.posts}
                className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                Manage posts
              </Link>
            </div>
            {posts.length > 0 ? (
              <ul className="divide-y">
                {posts.slice(0, 5).map(post => (
                  <li
                    key={post.id}
                    className="relative -mx-2 flex items-baseline justify-between gap-4 rounded-lg px-2 py-2.5 text-sm transition-colors hover:bg-accent/60 has-focus-visible:bg-accent/60"
                  >
                    <Link
                      href={routes.admin.post(post.id)}
                      className="min-w-0 truncate font-medium text-foreground outline-none after:absolute after:inset-0 after:rounded-lg after:content-[''] focus-visible:underline"
                    >
                      {post.title}
                    </Link>
                    <time dateTime={post.updatedAt} className="shrink-0 text-xs text-muted-foreground sm:text-sm">
                      {formatDate(post.updatedAt, locale)}
                    </time>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No posts yet.</p>
            )}
          </section>

          <section className="space-y-3 rounded-2xl border p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-medium">Recent agent runs</h2>
              <Link
                href={routes.admin.settingsAgent}
                className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
              >
                Agent settings
              </Link>
            </div>
            {agentSettings.recentRuns.length > 0 ? (
              <ul className="divide-y">
                {agentSettings.recentRuns.slice(0, 5).map(run => (
                  <li key={run.id} className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
                    <span className="min-w-0 truncate font-mono text-foreground">{run.model}</span>
                    <span className="shrink-0 text-xs text-muted-foreground sm:text-sm">
                      {run.stepCount} steps · {run.inputTokens + run.outputTokens} tok
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No agent runs recorded yet.</p>
            )}
          </section>
        </div>
      </main>
    </Canvas>
  )
}
