'use server'

import { revalidatePath } from 'next/cache'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { withAdmin } from '@/modules/auth/server/admin'
import { getAdminSession } from '@/modules/auth/server/auth'
import { withAuthUser } from '@/modules/auth/server/user'
import type { AdminCommentItem, CommentStatus, PublicCommentThread } from '../../model'
import { createCommentStore } from '../store'

export type CommentActionResult =
  | { status: 'success'; threads: PublicCommentThread[]; message?: string }
  | { status: 'error'; message: string; signInRequired?: boolean }

export type ModerateCommentActionResult =
  | { status: 'success'; items: AdminCommentItem[]; message?: string }
  | { status: 'error'; message: string; signInRequired?: boolean }

function revalidateCommentPaths(postId: string) {
  revalidatePath(routes.post(postId))
  revalidatePath(routes.admin.comments)
}

export async function createCommentAction(input: {
  postId: string
  parentId?: string | null
  body: string
}): Promise<CommentActionResult> {
  const result = await withAuthUser(async authSession =>
    withDatabase(async database => {
      const store = createCommentStore(database)
      const outcome = await store.createComment({
        postId: input.postId,
        userId: authSession.user.id,
        parentId: input.parentId ?? null,
        body: input.body,
        isAdmin: authSession.isAdmin,
      })

      if (outcome.status !== 'created') {
        return { status: 'error' as const, message: outcome.message }
      }

      const threads = await store.listVisibleForPost(outcome.comment.postId, {
        userId: authSession.user.id,
        isAdmin: authSession.isAdmin,
      })
      revalidateCommentPaths(outcome.comment.postId)

      return {
        status: 'success' as const,
        threads,
        message: authSession.isAdmin
          ? '评论已发布。'
          : '评论已提交，目前仅你和站点管理员可见，经作者精选后将公开展示。',
      }
    }),
  )

  if (!result.authorized) {
    return {
      status: 'error',
      message: result.reason === 'blocked' ? '你的账号已被限制发表评论。' : '请先使用 GitHub 登录。',
      signInRequired: result.reason === 'unauthenticated',
    }
  }
  return result.value
}

export async function updateOwnCommentAction(input: {
  id: string
  postId: string
  body: string
}): Promise<CommentActionResult> {
  const result = await withAuthUser(async authSession =>
    withDatabase(async database => {
      const store = createCommentStore(database)
      const outcome = await store.updateOwnComment({
        id: input.id,
        userId: authSession.user.id,
        body: input.body,
        isAdmin: authSession.isAdmin,
      })
      if (outcome.status !== 'updated') {
        return { status: 'error' as const, message: outcome.message }
      }

      const threads = await store.listVisibleForPost(outcome.comment.postId, {
        userId: authSession.user.id,
        isAdmin: authSession.isAdmin,
      })
      revalidateCommentPaths(outcome.comment.postId)

      return {
        status: 'success' as const,
        threads,
        message: authSession.isAdmin ? '评论已更新。' : '评论已更新，并重新进入作者待精选列表。',
      }
    }),
  )

  if (!result.authorized) {
    return {
      status: 'error',
      message: result.reason === 'blocked' ? '你的账号已被限制修改评论。' : '请先使用 GitHub 登录。',
      signInRequired: result.reason === 'unauthenticated',
    }
  }
  return result.value
}

export async function deleteCommentAction(input: {
  id: string
  postId: string
}): Promise<CommentActionResult> {
  const result = await withAuthUser(async authSession =>
    withDatabase(async database => {
      const store = createCommentStore(database)
      const outcome = await store.deleteComment({
        id: input.id,
        actorUserId: authSession.user.id,
        isAdmin: authSession.isAdmin,
      })
      if (outcome.status !== 'deleted') {
        return { status: 'error' as const, message: outcome.message }
      }

      const threads = await store.listVisibleForPost(outcome.postId, {
        userId: authSession.user.id,
        isAdmin: authSession.isAdmin,
      })
      revalidateCommentPaths(outcome.postId)
      return { status: 'success' as const, threads, message: '评论已删除。' }
    }),
  )

  if (!result.authorized) {
    return {
      status: 'error',
      message: result.reason === 'blocked' ? '你的账号已被限制操作。' : '请先使用 GitHub 登录。',
      signInRequired: result.reason === 'unauthenticated',
    }
  }
  return result.value
}

export async function moderateCommentAction(input: {
  id: string
  status: CommentStatus
  postId?: string
}): Promise<CommentActionResult> {
  const result = await withAdmin(async () => {
    const adminSession = await getAdminSession()
    return withDatabase(async database => {
      const store = createCommentStore(database)
      const outcome = await store.moderateComment({ id: input.id, status: input.status })
      if (outcome.status !== 'updated') {
        return { status: 'error' as const, message: outcome.message }
      }

      const targetPostId = input.postId ?? outcome.postId
      const threads = await store.listVisibleForPost(targetPostId, {
        userId: adminSession?.user.id ?? null,
        isAdmin: true,
      })
      revalidateCommentPaths(outcome.postId)
      return {
        status: 'success' as const,
        threads,
        message:
          outcome.statusValue === 'published'
            ? '已精选并公开该评论。'
            : outcome.statusValue === 'hidden'
              ? '已隐藏该评论。'
              : '已设为待精选状态。',
      }
    })
  })

  if (!result.authorized) {
    return { status: 'error', message: '请先以管理员身份登录。', signInRequired: true }
  }
  return result.value
}

export async function adminModerateCommentListAction(input: {
  id: string
  status: CommentStatus
}): Promise<ModerateCommentActionResult> {
  const result = await withAdmin(async () =>
    withDatabase(async database => {
      const store = createCommentStore(database)
      const outcome = await store.moderateComment({ id: input.id, status: input.status })
      if (outcome.status !== 'updated') {
        return { status: 'error' as const, message: outcome.message }
      }
      revalidateCommentPaths(outcome.postId)
      const items = await store.listForAdmin()
      return {
        status: 'success' as const,
        items,
        message:
          outcome.statusValue === 'published'
            ? '已精选公开该评论。'
            : outcome.statusValue === 'hidden'
              ? '已隐藏该评论。'
              : '已设为待精选。',
      }
    }),
  )

  if (!result.authorized) {
    return { status: 'error', message: '请先以管理员身份登录。', signInRequired: true }
  }
  return result.value
}

export async function adminDeleteCommentListAction(id: string): Promise<ModerateCommentActionResult> {
  const result = await withAdmin(async () => {
    const adminSession = await getAdminSession()
    return withDatabase(async database => {
      const store = createCommentStore(database)
      const outcome = await store.deleteComment({
        id,
        actorUserId: adminSession?.user.id ?? '',
        isAdmin: true,
      })
      if (outcome.status !== 'deleted') {
        return { status: 'error' as const, message: outcome.message }
      }
      revalidateCommentPaths(outcome.postId)
      const items = await store.listForAdmin()
      return { status: 'success' as const, items, message: '已删除评论。' }
    })
  })

  if (!result.authorized) {
    return { status: 'error', message: '请先以管理员身份登录。', signInRequired: true }
  }
  return result.value
}
