import 'server-only'
import { revalidatePath } from 'next/cache'
import { routes } from '@/lib/routes'

/**
 * 领域 → 关联路由的唯一缓存失效映射表。
 * 任何 Server Action 或 Route Handler 写库后统一调用这里的失效函数，
 * 新增消费某领域数据的页面时只需在此维护一处，避免各模块手写 `revalidatePath` 遗漏。
 */
export function revalidatePostMutation(options: {
  postId: string
  published?: boolean
  includeImport?: boolean
}) {
  revalidatePath(routes.admin.home)
  revalidatePath(routes.admin.posts)
  revalidatePath(routes.admin.post(options.postId))
  revalidatePath(routes.admin.postHistory(options.postId))
  revalidatePath(routes.admin.media)
  if (options.includeImport) {
    revalidatePath(routes.admin.import)
  }
  if (options.published) {
    revalidatePath(routes.home)
    revalidatePath(routes.blog)
    revalidatePath(routes.post(options.postId))
    revalidatePath(routes.search)
    revalidatePath(routes.admin.settingsHomepage)
    revalidatePath(routes.admin.comments)
    revalidatePath(routes.sitemap)
  }
}

export function revalidatePostReadingPage(postId: string) {
  revalidatePath(routes.post(postId))
}

export function revalidateGalleryMutation(id?: string) {
  revalidatePath(routes.home)
  revalidatePath(routes.gallery)
  if (id) revalidatePath(routes.galleryItem(id))
  revalidatePath(routes.search)
  revalidatePath(routes.admin.home)
  revalidatePath(routes.admin.media)
  revalidatePath(routes.admin.settingsHomepage)
  revalidatePath(routes.sitemap)
}

export function revalidateMediaMutation() {
  revalidatePath(routes.admin.home)
  revalidatePath(routes.admin.media)
}

export function revalidateStorageSettingsMutation() {
  revalidatePath(routes.admin.home)
  revalidatePath(routes.admin.media)
  revalidatePath(routes.admin.settingsStorage)
}

export function revalidateCommentMutation(postId: string) {
  revalidatePath(routes.post(postId))
  revalidatePath(routes.admin.comments)
  revalidatePath(routes.admin.home)
}

export function revalidateCommentWebhookMutation() {
  revalidatePath(routes.admin.settingsSite)
  revalidatePath(routes.admin.comments)
}

export function revalidateUserControlMutation() {
  revalidatePath(routes.admin.settingsAgent)
  revalidatePath(routes.admin.comments)
}

export function revalidateHomeConfigMutation() {
  revalidatePath(routes.home)
  revalidatePath(routes.admin.home)
  revalidatePath(routes.admin.settingsHomepage)
}

export function revalidateSiteConfigMutation() {
  revalidatePath(routes.home, 'layout')
}

export function revalidateAgentSettingsMutation() {
  revalidatePath(routes.home, 'layout')
}
