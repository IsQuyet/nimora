import 'server-only'
import { randomUUID } from 'node:crypto'
import { and, asc, count, desc, eq, isNull, type SQL } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { postPublished, posts } from '@/modules/posts/server/schema'
import {
  deriveConversationTitle,
  NEW_CONVERSATION_TITLE,
  type AdminAgentUIMessage,
  type AgentConversationDetail,
  type AgentConversationSummary,
  type AgentRunSummary,
} from '../model'
import { agentConversations, agentMessages, agentRuns } from './schema'

async function resolveExistingPostId(
  database: Pick<AppDatabase, 'select'>,
  postId?: string | null,
  options: { publishedOnly?: boolean } = {},
): Promise<string | null> {
  if (!postId) return null
  if (options.publishedOnly) {
    const [row] = await database
      .select({ id: postPublished.postId })
      .from(postPublished)
      .where(eq(postPublished.postId, postId))
      .limit(1)
    return row ? row.id : null
  }
  const [row] = await database.select({ id: posts.id }).from(posts).where(eq(posts.id, postId)).limit(1)
  return row ? row.id : null
}

function buildUserScopePredicate(userId: string | null | undefined): SQL | undefined {
  if (userId === undefined) return undefined
  return userId === null ? isNull(agentConversations.userId) : eq(agentConversations.userId, userId)
}

export type AgentConversationStore = {
  listConversations(options?: { postId?: string | null; userId?: string | null; limit?: number }): Promise<AgentConversationSummary[]>
  getConversation(id: string, options?: { userId?: string | null }): Promise<AgentConversationDetail | null>
  createConversation(input: {
    id?: string
    title?: string
    postId?: string | null
    publishedOnly?: boolean
    userId?: string | null
    model: string
  }): Promise<AgentConversationSummary>
  saveMessages(input: {
    conversationId: string
    userId?: string | null
    postId?: string | null
    publishedOnly?: boolean
    model: string
    messages: AdminAgentUIMessage[]
  }): Promise<AgentConversationSummary>
  recordRun(input: {
    runId?: string
    conversationId: string
    userId?: string | null
    model: string
    stepCount: number
    inputTokens: number
    outputTokens: number
    stoppedBy: string
  }): Promise<AgentRunSummary>
  deleteConversation(id: string, options?: { userId?: string | null }): Promise<boolean>
}

export function createAgentConversationStore(database: AppDatabase): AgentConversationStore {
  async function listConversations(options: {
    postId?: string | null
    userId?: string | null
    limit?: number
  } = {}): Promise<AgentConversationSummary[]> {
    const limit = Math.min(Math.max(options.limit ?? 30, 1), 100)
    const conditions: SQL[] = []
    if (options.postId) {
      conditions.push(eq(agentConversations.postId, options.postId))
    }
    const userPredicate = buildUserScopePredicate(options.userId)
    if (userPredicate) {
      conditions.push(userPredicate)
    }

    const baseQuery = database
      .select({
        id: agentConversations.id,
        title: agentConversations.title,
        postId: agentConversations.postId,
        model: agentConversations.model,
        createdAt: agentConversations.createdAt,
        updatedAt: agentConversations.updatedAt,
        messageCount: count(agentMessages.id),
      })
      .from(agentConversations)
      .leftJoin(agentMessages, eq(agentMessages.conversationId, agentConversations.id))

    const filtered = conditions.length > 0 ? baseQuery.where(and(...conditions)) : baseQuery

    return filtered
      .groupBy(agentConversations.id)
      .orderBy(desc(agentConversations.updatedAt), desc(agentConversations.id))
      .limit(limit)
  }

  async function getConversation(id: string, options: { userId?: string | null } = {}): Promise<AgentConversationDetail | null> {
    const conditions: SQL[] = [eq(agentConversations.id, id)]
    const userPredicate = buildUserScopePredicate(options.userId)
    if (userPredicate) {
      conditions.push(userPredicate)
    }

    const [row] = await database
      .select()
      .from(agentConversations)
      .where(and(...conditions))
      .limit(1)
    if (!row) return null

    const [messageRows, runRows] = await Promise.all([
      database
        .select()
        .from(agentMessages)
        .where(eq(agentMessages.conversationId, id))
        .orderBy(asc(agentMessages.sortOrder), asc(agentMessages.id)),
      database
        .select()
        .from(agentRuns)
        .where(eq(agentRuns.conversationId, id))
        .orderBy(desc(agentRuns.id))
        .limit(20),
    ])

    const messages: AdminAgentUIMessage[] = messageRows.map(msg => ({
      id: msg.id,
      role: msg.role,
      parts: msg.parts as AdminAgentUIMessage['parts'],
    }))

    return {
      conversation: {
        ...row,
        messageCount: messages.length,
      },
      messages,
      runs: runRows.map(run => ({
        id: run.id,
        model: run.model,
        stepCount: run.stepCount,
        inputTokens: run.inputTokens,
        outputTokens: run.outputTokens,
        stoppedBy: run.stoppedBy,
        createdAt: run.createdAt,
      })),
    }
  }

  async function createConversation(input: {
    id?: string
    title?: string
    postId?: string | null
    publishedOnly?: boolean
    userId?: string | null
    model: string
  }): Promise<AgentConversationSummary> {
    const now = new Date().toISOString()
    const id = input.id ?? randomUUID()
    const title = input.title?.trim() || NEW_CONVERSATION_TITLE
    const linkedPostId = await resolveExistingPostId(database, input.postId, {
      publishedOnly: input.publishedOnly,
    })
    const [inserted] = await database
      .insert(agentConversations)
      .values({
        id,
        title,
        userId: input.userId ?? null,
        postId: linkedPostId,
        model: input.model,
        createdAt: now,
        updatedAt: now,
      })
      .returning()
    return { ...inserted, messageCount: 0 }
  }

  async function saveMessages(input: {
    conversationId: string
    userId?: string | null
    postId?: string | null
    publishedOnly?: boolean
    model: string
    messages: AdminAgentUIMessage[]
  }): Promise<AgentConversationSummary> {
    const now = new Date().toISOString()
    return database.transaction(async transaction => {
      const [existing] = await transaction
        .select()
        .from(agentConversations)
        .where(eq(agentConversations.id, input.conversationId))
        .for('update')

      if (existing && input.userId !== undefined && existing.userId !== input.userId) {
        throw new Error('无权访问该对话记录。')
      }

      const derived = deriveConversationTitle(input.messages)
      const linkedPostId =
        input.postId !== undefined
          ? await resolveExistingPostId(transaction as unknown as AppDatabase, input.postId, {
              publishedOnly: input.publishedOnly,
            })
          : undefined
      let conversationRow = existing

      if (!conversationRow) {
        const [inserted] = await transaction
          .insert(agentConversations)
          .values({
            id: input.conversationId,
            title: derived,
            userId: input.userId ?? null,
            postId: linkedPostId ?? null,
            model: input.model,
            createdAt: now,
            updatedAt: now,
          })
          .returning()
        conversationRow = inserted
      } else {
        const nextTitle =
          conversationRow.title === NEW_CONVERSATION_TITLE && derived !== NEW_CONVERSATION_TITLE
            ? derived
            : conversationRow.title
        const [updated] = await transaction
          .update(agentConversations)
          .set({
            title: nextTitle,
            model: input.model,
            postId: linkedPostId !== undefined ? linkedPostId : conversationRow.postId,
            updatedAt: now,
          })
          .where(eq(agentConversations.id, input.conversationId))
          .returning()
        conversationRow = updated
      }

      await transaction
        .delete(agentMessages)
        .where(eq(agentMessages.conversationId, input.conversationId))

      const persistedRows = input.messages
        .filter((msg): msg is AdminAgentUIMessage & { role: 'user' | 'assistant' } =>
          msg.role === 'user' || msg.role === 'assistant',
        )
        .map((msg, index) => ({
          conversationId: input.conversationId,
          id: msg.id,
          sortOrder: index,
          role: msg.role,
          parts: msg.parts as unknown as Array<Record<string, unknown>>,
          createdAt: now,
        }))

      if (persistedRows.length > 0) {
        await transaction.insert(agentMessages).values(persistedRows)
      }

      return {
        ...conversationRow,
        messageCount: persistedRows.length,
      }
    })
  }

  async function recordRun(input: {
    runId?: string
    conversationId: string
    userId?: string | null
    model: string
    stepCount: number
    inputTokens: number
    outputTokens: number
    stoppedBy: string
  }): Promise<AgentRunSummary> {
    const now = new Date().toISOString()
    const baseInsert = database
      .insert(agentRuns)
      .values({
        runId: input.runId ?? null,
        conversationId: input.conversationId,
        userId: input.userId ?? null,
        model: input.model,
        stepCount: input.stepCount,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
        stoppedBy: input.stoppedBy,
        createdAt: now,
      })

    const [inserted] = input.runId
      ? await baseInsert
          .onConflictDoUpdate({
            target: agentRuns.runId,
            set: {
              stepCount: input.stepCount,
              inputTokens: input.inputTokens,
              outputTokens: input.outputTokens,
              stoppedBy: input.stoppedBy,
            },
          })
          .returning()
      : await baseInsert.returning()

    return {
      id: inserted.id,
      model: inserted.model,
      stepCount: inserted.stepCount,
      inputTokens: inserted.inputTokens,
      outputTokens: inserted.outputTokens,
      stoppedBy: inserted.stoppedBy,
      createdAt: inserted.createdAt,
    }
  }

  async function deleteConversation(id: string, options: { userId?: string | null } = {}): Promise<boolean> {
    const conditions: SQL[] = [eq(agentConversations.id, id)]
    const userPredicate = buildUserScopePredicate(options.userId)
    if (userPredicate) {
      conditions.push(userPredicate)
    }

    const deleted = await database
      .delete(agentConversations)
      .where(and(...conditions))
      .returning({ id: agentConversations.id })
    return deleted.length > 0
  }

  return {
    listConversations,
    getConversation,
    createConversation,
    saveMessages,
    recordRun,
    deleteConversation,
  }
}
