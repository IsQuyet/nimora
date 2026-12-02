import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import type { UserControlStatus } from '@/modules/auth/model'
import { account, user, userControls } from '@/modules/auth/server/schema'
import { postPublications, postPublished, postRevisions } from '@/modules/posts/server/schema'
import {
  COMMENT_COOLDOWN_SECONDS,
  createCommentInputSchema,
  moderateCommentInputSchema,
  updateCommentInputSchema,
  type AdminCommentItem,
  type CommentEntry,
  type CommentStatus,
  type PublicCommentThread,
} from '../model'
import { postComments } from './schema'

function resolveAdminGithubId(environment: NodeJS.ProcessEnv = process.env): string {
  return environment.ADMIN_GITHUB_ID?.trim() ?? ''
}

async function resolveAdminAuthorSet(database: Pick<AppDatabase, 'select'>, userIds: string[]): Promise<Set<string>> {
  const adminGithubId = resolveAdminGithubId()
  if (!adminGithubId || userIds.length === 0) return new Set()

  const uniqueIds = Array.from(new Set(userIds))
  const rows = await database
    .select({
      userId: account.userId,
      accountId: account.accountId,
    })
    .from(account)
    .where(and(inArray(account.userId, uniqueIds), eq(account.providerId, 'github')))

  return new Set(rows.filter(row => row.accountId === adminGithubId).map(row => row.userId))
}

async function resolveUserNamesById(
  database: Pick<AppDatabase, 'select'>,
  userIds: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const uniqueIds = Array.from(new Set(userIds.filter((id): id is string => Boolean(id))))
  if (uniqueIds.length === 0) return new Map()

  const rows = await database
    .select({ id: user.id, name: user.name })
    .from(user)
    .where(inArray(user.id, uniqueIds))

  return new Map(rows.map(row => [row.id, row.name]))
}

function mapCommentRow(
  row: {
    id: string
    postId: string
    userId: string
    parentId: string | null
    replyToUserId?: string | null
    body: string
    status: CommentStatus
    createdAt: string
    updatedAt: string
    authorName: string
    authorImage: string | null
  },
  adminUserIds: ReadonlySet<string>,
  replyTargetNames: ReadonlyMap<string, string>,
  viewerUserId?: string | null,
): CommentEntry {
  return {
    id: row.id,
    postId: row.postId,
    parentId: row.parentId,
    replyToAuthor: row.replyToUserId
      ? { id: row.replyToUserId, name: replyTargetNames.get(row.replyToUserId) ?? 'User' }
      : null,
    body: row.body,
    status: row.status,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    author: {
      id: row.userId,
      name: row.authorName,
      image: row.authorImage,
      isAdmin: adminUserIds.has(row.userId),
    },
    isOwn: Boolean(viewerUserId && row.userId === viewerUserId),
  }
}

export type CreateCommentResult =
  | { status: 'created'; comment: CommentEntry }
  | { status: 'blocked'; message: string }
  | { status: 'not_found'; message: string }
  | { status: 'rate_limited'; retryAfterSeconds: number; message: string }
  | { status: 'invalid'; reason?: 'parent_not_found' | 'parent_unavailable'; message: string }

export type UpdateCommentResult =
  | { status: 'updated'; comment: CommentEntry }
  | { status: 'blocked' | 'not_found'; message: string }
  | { status: 'forbidden'; reason?: 'not_owner' | 'hidden'; message: string }

export type DeleteCommentResult =
  | { status: 'deleted'; postId: string }
  | { status: 'forbidden' | 'not_found'; message: string }

export type ModerateCommentResult =
  | { status: 'updated'; postId: string; statusValue: CommentStatus }
  | { status: 'not_found'; message: string }

export function createCommentStore(database: AppDatabase) {
  async function listVisibleForPost(
    postId: string,
    viewer: { userId?: string | null; isAdmin?: boolean } = {},
  ): Promise<PublicCommentThread[]> {
    const isAdmin = Boolean(viewer.isAdmin)
    const viewerUserId = viewer.userId ?? null

    // 将可见性过滤下推到 SQL，避免匿名访问读取大量 pending/hidden 评论并加安全上限
    const visibilityCondition = isAdmin
      ? eq(postComments.postId, postId)
      : viewerUserId
        ? and(
            eq(postComments.postId, postId),
            or(
              eq(postComments.status, 'published'),
              and(eq(postComments.userId, viewerUserId), eq(postComments.status, 'pending')),
            ),
          )
        : and(eq(postComments.postId, postId), eq(postComments.status, 'published'))

    const rows = await database
      .select({
        id: postComments.id,
        postId: postComments.postId,
        userId: postComments.userId,
        parentId: postComments.parentId,
        replyToUserId: postComments.replyToUserId,
        body: postComments.body,
        status: postComments.status,
        createdAt: postComments.createdAt,
        updatedAt: postComments.updatedAt,
        authorName: user.name,
        authorImage: user.image,
      })
      .from(postComments)
      .innerJoin(user, eq(postComments.userId, user.id))
      .where(visibilityCondition)
      .orderBy(asc(postComments.createdAt), asc(postComments.id))
      .limit(500)

    if (rows.length === 0) return []

    const adminUserIds = await resolveAdminAuthorSet(
      database,
      rows.map(row => row.userId),
    )
    const replyTargetNames = await resolveUserNamesById(
      database,
      rows.map(row => row.replyToUserId),
    )

    const threadMap = new Map<string, PublicCommentThread>()
    const visibleReplies: Array<(typeof rows)[number]> = []

    for (const row of rows) {
      if (!row.parentId) {
        threadMap.set(row.id, {
          ...mapCommentRow(row, adminUserIds, replyTargetNames, viewerUserId),
          replies: [],
        })
      } else {
        visibleReplies.push(row)
      }
    }

    for (const reply of visibleReplies) {
      if (!reply.parentId) continue
      const parentThread = threadMap.get(reply.parentId)
      if (!parentThread) continue

      const parentVisibleForReply =
        isAdmin ||
        parentThread.status === 'published' ||
        (Boolean(viewerUserId) && parentThread.isOwn && reply.userId === viewerUserId)
      if (!parentVisibleForReply) continue

      parentThread.replies.push(mapCommentRow(reply, adminUserIds, replyTargetNames, viewerUserId))
    }

    return Array.from(threadMap.values())
  }

  async function createComment(input: {
    postId: string
    userId: string
    parentId?: string | null
    body: string
    isAdmin?: boolean
    now?: Date
  }): Promise<CreateCommentResult> {
    const parsed = createCommentInputSchema.parse({
      postId: input.postId,
      parentId: input.parentId ?? null,
      body: input.body,
    })
    const now = input.now ?? new Date()
    const nowIso = now.toISOString()
    const nowMs = now.getTime()
    const isAdmin = Boolean(input.isAdmin)

    return database.transaction(async tx => {
      const [control] = await tx
        .select()
        .from(userControls)
        .where(eq(userControls.userId, input.userId))
        .limit(1)
      if (control?.status === 'blocked') {
        return { status: 'blocked', message: 'Your account has been restricted from commenting.' }
      }

      const [publishedPost] = await tx
        .select({ postId: postPublished.postId })
        .from(postPublished)
        .where(eq(postPublished.postId, parsed.postId))
        .limit(1)
      if (!publishedPost) {
        return { status: 'not_found', message: 'This post does not exist or is not published.' }
      }

      if (!isAdmin) {
        // 对当前用户记录加行锁，串行化同一用户的并发发表请求，杜绝 30 秒冷却竞态绕过
        await tx
          .select({ id: user.id })
          .from(user)
          .where(eq(user.id, input.userId))
          .for('update')

        const [latest] = await tx
          .select({ createdAt: postComments.createdAt })
          .from(postComments)
          .where(eq(postComments.userId, input.userId))
          .orderBy(desc(postComments.createdAt), desc(postComments.id))
          .limit(1)

        if (latest) {
          const elapsedMs = nowMs - Date.parse(latest.createdAt)
          const cooldownMs = COMMENT_COOLDOWN_SECONDS * 1000
          if (Number.isFinite(elapsedMs) && elapsedMs < cooldownMs) {
            const retryAfterSeconds = Math.max(1, Math.ceil((cooldownMs - elapsedMs) / 1000))
            return {
              status: 'rate_limited',
              retryAfterSeconds,
              message: `You are commenting too quickly. Please wait ${retryAfterSeconds}s.`,
            }
          }
        }
      }

      let actualParentId: string | null = null
      let replyToUserId: string | null = null
      let replyToAuthor: { id: string; name: string } | null = null

      if (parsed.parentId) {
        const [target] = await tx
          .select()
          .from(postComments)
          .where(and(eq(postComments.id, parsed.parentId), eq(postComments.postId, parsed.postId)))
          .limit(1)

        if (!target) {
          return {
            status: 'invalid',
            reason: 'parent_not_found',
            message: 'The comment you are replying to no longer exists.',
          }
        }

        const canReplyToTarget =
          isAdmin ||
          target.status === 'published' ||
          (target.status === 'pending' && target.userId === input.userId)
        if (!canReplyToTarget) {
          return {
            status: 'invalid',
            reason: 'parent_unavailable',
            message: 'You cannot reply to this comment.',
          }
        }

        if (target.parentId !== null) {
          // 扁平楼中楼：回复二级评论时自动归并至其所属一级主评论下，同时保留被回复人信息
          const [rootParent] = await tx
            .select()
            .from(postComments)
            .where(and(eq(postComments.id, target.parentId), eq(postComments.postId, parsed.postId)))
            .limit(1)
          const canReplyToRoot =
            rootParent &&
            (isAdmin ||
              rootParent.status === 'published' ||
              (rootParent.status === 'pending' && rootParent.userId === input.userId))
          if (!rootParent || !canReplyToRoot) {
            return {
              status: 'invalid',
              reason: 'parent_unavailable',
              message: 'You cannot reply to this comment.',
            }
          }
          actualParentId = rootParent.id
          replyToUserId = target.userId
          const names = await resolveUserNamesById(tx as unknown as AppDatabase, [replyToUserId])
          replyToAuthor = { id: replyToUserId, name: names.get(replyToUserId) ?? 'User' }
        } else {
          actualParentId = target.id
        }
      }

      const id = randomUUID()
      const status: CommentStatus = isAdmin ? 'published' : 'pending'
      const [inserted] = await tx
        .insert(postComments)
        .values({
          id,
          postId: parsed.postId,
          userId: input.userId,
          parentId: actualParentId,
          replyToUserId,
          body: parsed.body,
          status,
          createdAt: nowIso,
          updatedAt: nowIso,
        })
        .returning()

      const [authorRow] = await tx
        .select({ name: user.name, image: user.image })
        .from(user)
        .where(eq(user.id, input.userId))
        .limit(1)

      return {
        status: 'created',
        comment: {
          id: inserted.id,
          postId: inserted.postId,
          parentId: inserted.parentId,
          replyToAuthor,
          body: inserted.body,
          status: inserted.status,
          createdAt: inserted.createdAt,
          updatedAt: inserted.updatedAt,
          author: {
            id: input.userId,
            name: authorRow?.name ?? 'User',
            image: authorRow?.image ?? null,
            isAdmin,
          },
          isOwn: true,
        },
      }
    })
  }

  async function updateOwnComment(input: {
    id: string
    userId: string
    body: string
    isAdmin?: boolean
    now?: Date
  }): Promise<UpdateCommentResult> {
    const parsed = updateCommentInputSchema.parse({ id: input.id, body: input.body })
    const nowIso = (input.now ?? new Date()).toISOString()
    const isAdmin = Boolean(input.isAdmin)

    return database.transaction(async tx => {
      const [control] = await tx
        .select()
        .from(userControls)
        .where(eq(userControls.userId, input.userId))
        .limit(1)
      if (control?.status === 'blocked') {
        return { status: 'blocked', message: 'Your account has been restricted from commenting.' }
      }

      const [existing] = await tx
        .select()
        .from(postComments)
        .where(eq(postComments.id, parsed.id))
        .limit(1)
      if (!existing) {
        return { status: 'not_found', message: 'Comment not found or already removed.' }
      }
      if (existing.userId !== input.userId) {
        return {
          status: 'forbidden',
          reason: 'not_owner',
          message: 'You can only edit your own comments.',
        }
      }
      if (existing.status === 'hidden' && !isAdmin) {
        return {
          status: 'forbidden',
          reason: 'hidden',
          message: 'Hidden comments cannot be edited.',
        }
      }

      // 普通用户编辑已经公开精选的评论后自动回到待精选（pending），防止通过二次修改植入恶意内容
      const nextStatus: CommentStatus = isAdmin ? existing.status : 'pending'
      const [updated] = await tx
        .update(postComments)
        .set({
          body: parsed.body,
          status: nextStatus,
          updatedAt: nowIso,
        })
        .where(eq(postComments.id, parsed.id))
        .returning()

      // 事务内严格串行查询，避免在同一 pg PoolClient / PGlite 事务连接上并发派发 SQL
      const [authorRow] = await tx
        .select({ name: user.name, image: user.image })
        .from(user)
        .where(eq(user.id, input.userId))
        .limit(1)
      const replyNames = await resolveUserNamesById(tx as unknown as AppDatabase, [updated.replyToUserId])

      return {
        status: 'updated',
        comment: {
          id: updated.id,
          postId: updated.postId,
          parentId: updated.parentId,
          replyToAuthor: updated.replyToUserId
            ? { id: updated.replyToUserId, name: replyNames.get(updated.replyToUserId) ?? 'User' }
            : null,
          body: updated.body,
          status: updated.status,
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
          author: {
            id: input.userId,
            name: authorRow?.name ?? 'User',
            image: authorRow?.image ?? null,
            isAdmin,
          },
          isOwn: true,
        },
      }
    })
  }

  async function deleteComment(input: {
    id: string
    actorUserId: string
    isAdmin?: boolean
  }): Promise<DeleteCommentResult> {
    const [existing] = await database
      .select()
      .from(postComments)
      .where(eq(postComments.id, input.id))
      .limit(1)

    if (!existing) {
      return { status: 'not_found', message: 'Comment not found or already removed.' }
    }
    if (!input.isAdmin && existing.userId !== input.actorUserId) {
      return { status: 'forbidden', message: 'You do not have permission to delete this comment.' }
    }

    await database.delete(postComments).where(eq(postComments.id, input.id))
    return { status: 'deleted', postId: existing.postId }
  }

  async function moderateComment(input: {
    id: string
    status: CommentStatus
    now?: Date
  }): Promise<ModerateCommentResult> {
    const parsed = moderateCommentInputSchema.parse({ id: input.id, status: input.status })
    const nowIso = (input.now ?? new Date()).toISOString()
    const [updated] = await database
      .update(postComments)
      .set({
        status: parsed.status,
        updatedAt: nowIso,
      })
      .where(eq(postComments.id, parsed.id))
      .returning({ id: postComments.id, postId: postComments.postId, status: postComments.status })

    if (!updated) {
      return { status: 'not_found', message: 'Comment not found or already removed.' }
    }
    return { status: 'updated', postId: updated.postId, statusValue: updated.status }
  }

  async function listForAdmin(options: { status?: CommentStatus | 'all'; limit?: number } = {}): Promise<AdminCommentItem[]> {
    const limit = Math.min(Math.max(options.limit ?? 100, 1), 300)
    const baseQuery = database
      .select({
        id: postComments.id,
        postId: postComments.postId,
        userId: postComments.userId,
        parentId: postComments.parentId,
        replyToUserId: postComments.replyToUserId,
        body: postComments.body,
        status: postComments.status,
        createdAt: postComments.createdAt,
        updatedAt: postComments.updatedAt,
        authorName: user.name,
        authorImage: user.image,
        controlStatus: userControls.status,
        postTitle: postRevisions.title,
      })
      .from(postComments)
      .innerJoin(user, eq(postComments.userId, user.id))
      .leftJoin(userControls, eq(userControls.userId, postComments.userId))
      .leftJoin(postPublished, eq(postPublished.postId, postComments.postId))
      .leftJoin(postPublications, eq(postPublications.id, postPublished.publicationId))
      .leftJoin(postRevisions, eq(postRevisions.id, postPublications.revisionId))

    const filtered =
      options.status && options.status !== 'all'
        ? baseQuery.where(eq(postComments.status, options.status))
        : baseQuery

    const rows = await filtered
      .orderBy(desc(postComments.createdAt), desc(postComments.id))
      .limit(limit)

    const [adminUserIds, replyTargetNames] = await Promise.all([
      resolveAdminAuthorSet(database, rows.map(row => row.userId)),
      resolveUserNamesById(database, rows.map(row => row.replyToUserId)),
    ])

    return rows.map(row => ({
      ...mapCommentRow(row, adminUserIds, replyTargetNames),
      postTitle: row.postTitle ?? null,
      authorStatus: (row.controlStatus as UserControlStatus | null) ?? 'active',
    }))
  }

  return {
    listVisibleForPost,
    createComment,
    updateOwnComment,
    deleteComment,
    moderateComment,
    listForAdmin,
  }
}
