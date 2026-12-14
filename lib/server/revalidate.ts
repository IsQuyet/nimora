import 'server-only'
import { revalidatePath } from 'next/cache'
import { routes } from '@/lib/routes'

function safeRevalidatePath(path: string, type?: 'layout' | 'page') {
  try {
    if (type) {
      revalidatePath(path, type)
    } else {
      revalidatePath(path)
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes('static generation store missing')) {
      return
    }
    throw error
  }
}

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
  safeRevalidatePath(routes.admin.home)
  safeRevalidatePath(routes.admin.posts)
  safeRevalidatePath(routes.admin.post(options.postId))
  safeRevalidatePath(routes.admin.postHistory(options.postId))
  safeRevalidatePath(routes.admin.media)
  if (options.includeImport) {
    safeRevalidatePath(routes.admin.import)
  }
  if (options.published) {
    safeRevalidatePath(routes.home)
    safeRevalidatePath(routes.blog)
    safeRevalidatePath(routes.post(options.postId))
    // 文章发布/改链/撤稿/删文会影响其他已发布文章的反向站内关联与相邻翻页导航。
    safeRevalidatePath('/blog/[id]', 'page')
    safeRevalidatePath(routes.search)
    safeRevalidatePath(routes.admin.settingsSite)
    safeRevalidatePath(routes.admin.comments)
    safeRevalidatePath(routes.sitemap)
  }
}

export function revalidatePostReadingPage(postId: string) {
  safeRevalidatePath(routes.post(postId))
}

export function revalidateGalleryMutation(id?: string) {
  safeRevalidatePath(routes.home)
  safeRevalidatePath(routes.gallery)
  if (id) safeRevalidatePath(routes.galleryItem(id))
  safeRevalidatePath(routes.search)
  safeRevalidatePath(routes.admin.home)
  safeRevalidatePath(routes.admin.media)
  safeRevalidatePath(routes.admin.settingsSite)
  safeRevalidatePath(routes.sitemap)
}

export function revalidateMediaMutation() {
  safeRevalidatePath(routes.admin.home)
  safeRevalidatePath(routes.admin.media)
}

export function revalidateStorageSettingsMutation() {
  safeRevalidatePath(routes.admin.home)
  safeRevalidatePath(routes.admin.media)
  safeRevalidatePath(routes.admin.settingsSystem)
}

export function revalidateCommentMutation(postId: string) {
  safeRevalidatePath(routes.post(postId))
  safeRevalidatePath(routes.admin.comments)
  safeRevalidatePath(routes.admin.home)
}

export function revalidateCommentWebhookMutation() {
  safeRevalidatePath(routes.admin.settingsSystem)
  safeRevalidatePath(routes.admin.comments)
}

export function revalidateUserControlMutation() {
  safeRevalidatePath(routes.admin.settingsAccess)
  safeRevalidatePath(routes.admin.comments)
}

export function revalidateSystemSecurityMutation() {
  safeRevalidatePath(routes.admin.settingsSystem)
  safeRevalidatePath(routes.admin.home)
}

export function revalidateHomeConfigMutation() {
  safeRevalidatePath(routes.home)
  safeRevalidatePath(routes.admin.home)
  safeRevalidatePath(routes.admin.settingsSite)
}

export function revalidateSiteConfigMutation() {
  safeRevalidatePath(routes.home, 'layout')
}

export function revalidateAgentSettingsMutation() {
  // 根布局 app/layout.tsx 不消费 LLM/Agent 状态，仅精准失效公开壳与后台受保护壳，避免无谓触发根 generateMetadata 导致标签页标题跳变。
  safeRevalidatePath('/(public)', 'layout')
  safeRevalidatePath('/admin/(protected)', 'layout')
}
