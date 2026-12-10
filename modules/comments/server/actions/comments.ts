'use server'

import { after } from 'next/server'
import { getMessages } from '@/lib/i18n'
import { getRequestLocale } from '@/modules/preferences/server/locale'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidateCommentMutation } from '@/lib/server/revalidate'
import { withAdmin } from '@/modules/auth/server/admin'
import { runAdminAction } from '@/modules/auth/server/admin-action'
import { getAdminSession } from '@/modules/auth/server/auth'
import { withAuthUser } from '@/modules/auth/server/user'
import {
  createCommentInputSchema,
  moderateCommentInputSchema,
  updateCommentInputSchema,
  type AdminCommentItem,
  type CommentStatus,
  type PublicCommentThread,
} from '../../model'
import { createCommentStore, type CreateCommentResult, type UpdateCommentResult } from '../store'
import { dispatchPendingCommentWebhook } from '../credentials-webhook'

export type CommentActionResult =
  | { status: 'success'; threads: PublicCommentThread[]; message?: string }
  | { status: 'error'; message: string; signInRequired?: boolean }

export type ModerateCommentActionResult =
  | { status: 'success'; items: AdminCommentItem[]; message?: string }
  | { status: 'error'; message: string; signInRequired?: boolean }

function revalidateCommentPaths(postId: string) {
  revalidateCommentMutation(postId)
}

function mapCreateErrorMessage(
  outcome: Exclude<CreateCommentResult, { status: 'created' }>,
  msg: ReturnType<typeof getMessages>['comments'],
): string {
  switch (outcome.status) {
    case 'blocked':
      return msg.blockedAction
    case 'not_found':
      return msg.postNotFound
    case 'rate_limited':
      return msg.rateLimited(outcome.retryAfterSeconds)
    case 'invalid':
      return outcome.reason === 'parent_not_found' ? msg.parentNotFound : msg.parentUnavailable
  }
}

function mapUpdateErrorMessage(
  outcome: Exclude<UpdateCommentResult, { status: 'updated' }>,
  msg: ReturnType<typeof getMessages>['comments'],
): string {
  switch (outcome.status) {
    case 'blocked':
      return msg.blockedAction
    case 'not_found':
      return msg.notFound
    case 'forbidden':
      return outcome.reason === 'hidden' ? msg.hiddenNoEdit : msg.forbiddenEdit
  }
}

function scheduleBackgroundTask(task: () => Promise<void>) {
  try {
    after(task)
  } catch {
    // 测试环境或非 Next 请求作用域下安全退回异步执行
    void task()
  }
}

export async function createCommentAction(input: {
  postId: string
  parentId?: string | null
  body: string
}): Promise<CommentActionResult> {
  const messages = getMessages(await getRequestLocale()).comments
  const result = await withAuthUser(async authSession => {
    const parsed = createCommentInputSchema.safeParse({
      postId: input?.postId,
      parentId: input?.parentId ?? null,
      body: input?.body,
    })
    if (!parsed.success) {
      return { status: 'error' as const, message: messages.invalidBody }
    }

    return withDatabase(async database => {
      const store = createCommentStore(database)
      const outcome = await store.createComment({
        postId: parsed.data.postId,
        userId: authSession.user.id,
        parentId: parsed.data.parentId ?? null,
        body: parsed.data.body,
        isAdmin: authSession.isAdmin,
      })

      if (outcome.status !== 'created') {
        return { status: 'error' as const, message: mapCreateErrorMessage(outcome, messages) }
      }

      const threads = await store.listVisibleForPost(outcome.comment.postId, {
        userId: authSession.user.id,
        isAdmin: authSession.isAdmin,
      })
      revalidateCommentPaths(outcome.comment.postId)

      if (outcome.comment.status === 'pending') {
        const notificationPayload = {
          commentId: outcome.comment.id,
          postId: outcome.comment.postId,
          authorName: authSession.user.name || 'GitHub member',
          body: outcome.comment.body,
          createdAt: outcome.comment.createdAt,
        }
        scheduleBackgroundTask(async () => {
          try {
            await withDatabase(db => dispatchPendingCommentWebhook(db, notificationPayload))
          } catch (err) {
            console.error('[comments:webhook] Failed to dispatch pending comment notification:', err)
          }
        })
      }

      return {
        status: 'success' as const,
        threads,
        message: authSession.isAdmin ? messages.submittedPublished : messages.submittedPending,
      }
    })
  })

  if (!result.authorized) {
    return {
      status: 'error',
      message: result.reason === 'blocked' ? messages.blockedAction : messages.signInRequired,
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
  const messages = getMessages(await getRequestLocale()).comments
  const result = await withAuthUser(async authSession => {
    const parsed = updateCommentInputSchema.safeParse({ id: input?.id, body: input?.body })
    if (!parsed.success) {
      return { status: 'error' as const, message: messages.invalidBody }
    }

    return withDatabase(async database => {
      const store = createCommentStore(database)
      const outcome = await store.updateOwnComment({
        id: parsed.data.id,
        userId: authSession.user.id,
        body: parsed.data.body,
        isAdmin: authSession.isAdmin,
      })
      if (outcome.status !== 'updated') {
        return { status: 'error' as const, message: mapUpdateErrorMessage(outcome, messages) }
      }

      const threads = await store.listVisibleForPost(outcome.comment.postId, {
        userId: authSession.user.id,
        isAdmin: authSession.isAdmin,
      })
      revalidateCommentPaths(outcome.comment.postId)

      return {
        status: 'success' as const,
        threads,
        message: authSession.isAdmin ? messages.updatedAdmin : messages.updatedMember,
      }
    })
  })

  if (!result.authorized) {
    return {
      status: 'error',
      message: result.reason === 'blocked' ? messages.blockedAction : messages.signInRequired,
      signInRequired: result.reason === 'unauthenticated',
    }
  }
  return result.value
}

export async function deleteCommentAction(input: {
  id: string
  postId: string
}): Promise<CommentActionResult> {
  const messages = getMessages(await getRequestLocale()).comments
  const result = await withAuthUser(async authSession => {
    const idParsed = moderateCommentInputSchema.shape.id.safeParse(input?.id)
    if (!idParsed.success) {
      return { status: 'error' as const, message: messages.notFound }
    }

    return withDatabase(async database => {
      const store = createCommentStore(database)
      const outcome = await store.deleteComment({
        id: idParsed.data,
        actorUserId: authSession.user.id,
        isAdmin: authSession.isAdmin,
      })
      if (outcome.status !== 'deleted') {
        return {
          status: 'error' as const,
          message: outcome.status === 'forbidden' ? messages.forbiddenDelete : messages.notFound,
        }
      }

      const threads = await store.listVisibleForPost(outcome.postId, {
        userId: authSession.user.id,
        isAdmin: authSession.isAdmin,
      })
      revalidateCommentPaths(outcome.postId)
      return { status: 'success' as const, threads, message: messages.deletedMessage }
    })
  })

  if (!result.authorized) {
    return {
      status: 'error',
      message: result.reason === 'blocked' ? messages.blockedAction : messages.signInRequired,
      signInRequired: result.reason === 'unauthenticated',
    }
  }
  return result.value
}

function withAdminCommentDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

export async function moderateCommentAction(input: {
  id: string
  status: CommentStatus
  postId?: string
}): Promise<CommentActionResult> {
  const t = getMessages(await getRequestLocale())
  const messages = t.comments
  return runAdminAction(
    withAdminCommentDatabase,
    {
      unauthorizedMessage: messages.adminRequired,
      errorLog: '[comments:moderate] Failed to moderate comment:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      const parsed = moderateCommentInputSchema.safeParse({ id: input?.id, status: input?.status })
      if (!parsed.success) {
        return { status: 'error' as const, message: messages.notFound }
      }
      const adminSession = await getAdminSession()
      const store = createCommentStore(database)
      const outcome = await store.moderateComment({ id: parsed.data.id, status: parsed.data.status })
      if (outcome.status !== 'updated') {
        return { status: 'error' as const, message: messages.notFound }
      }

      const targetPostId = outcome.postId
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
            ? messages.moderatedPublished
            : outcome.statusValue === 'hidden'
              ? messages.moderatedHidden
              : messages.moderatedPending,
      }
    },
  )
}

export async function adminModerateCommentListAction(input: {
  id: string
  status: CommentStatus
}): Promise<ModerateCommentActionResult> {
  const t = getMessages(await getRequestLocale())
  const messages = t.comments
  return runAdminAction(
    withAdminCommentDatabase,
    {
      unauthorizedMessage: messages.adminRequired,
      errorLog: '[comments:admin-moderate] Failed to moderate comment:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      const parsed = moderateCommentInputSchema.safeParse(input)
      if (!parsed.success) {
        return { status: 'error' as const, message: messages.notFound }
      }
      const store = createCommentStore(database)
      const outcome = await store.moderateComment({ id: parsed.data.id, status: parsed.data.status })
      if (outcome.status !== 'updated') {
        return { status: 'error' as const, message: messages.notFound }
      }
      revalidateCommentPaths(outcome.postId)
      const items = await store.listForAdmin()
      return {
        status: 'success' as const,
        items,
        message:
          outcome.statusValue === 'published'
            ? messages.moderatedPublished
            : outcome.statusValue === 'hidden'
              ? messages.moderatedHidden
              : messages.moderatedPending,
      }
    },
  )
}

export async function adminDeleteCommentListAction(id: string): Promise<ModerateCommentActionResult> {
  const t = getMessages(await getRequestLocale())
  const messages = t.comments
  return runAdminAction(
    withAdminCommentDatabase,
    {
      unauthorizedMessage: messages.adminRequired,
      errorLog: '[comments:admin-delete] Failed to delete comment:',
      errorMessage: t.common.tryAgain,
    },
    async database => {
      const idParsed = moderateCommentInputSchema.shape.id.safeParse(id)
      if (!idParsed.success) {
        return { status: 'error' as const, message: messages.notFound }
      }
      const adminSession = await getAdminSession()
      const store = createCommentStore(database)
      const outcome = await store.deleteComment({
        id: idParsed.data,
        actorUserId: adminSession?.user.id ?? '',
        isAdmin: true,
      })
      if (outcome.status !== 'deleted') {
        return { status: 'error' as const, message: messages.notFound }
      }
      revalidateCommentPaths(outcome.postId)
      const items = await store.listForAdmin()
      return { status: 'success' as const, items, message: messages.deletedMessage }
    },
  )
}
