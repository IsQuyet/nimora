import 'server-only'
import { randomUUID } from 'node:crypto'
import { asc, count, desc, eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { posts } from '@/modules/posts/server/schema'
import {
  deriveConversationTitle,
  NEW_CONVERSATION_TITLE,
  type AdminAgentUIMessage,
  type AgentConversationDetail,
  type AgentConversationSummary,
  type AgentRunSummary,
} from '../model'
import { agentConversations, agentMessages, agentRuns } from './schema'

async function resolveExistingPostId(database: Pick<AppDatabase, 'select'>, postId?: string | null): Promise<string | null> {
  if (!postId) return null
  const [row] = await database.select({ id: posts.id }).from(posts).where(eq(posts.id, postId)).limit(1)
  return row ? row.id : null
}

export type AgentConversationStore = {
  listConversations(options?: { postId?: string | null; limit?: number }): Promise<AgentConversationSummary[]>
  getConversation(id: string): Promise<AgentConversationDetail | null>
  createConversation(input: { id?: string; title?: string; postId?: string | null; model: string }): Promise<AgentConversationSummary>
  saveMessages(input: {
    conversationId: string
    postId?: string | null
    model: string
    messages: AdminAgentUIMessage[]
  }): Promise<AgentConversationSummary>
  recordRun(input: {
    conversationId: string
    model: string
    stepCount: number
    inputTokens: number
    outputTokens: number
    stoppedBy: string
  }): Promise<AgentRunSummary>
  deleteConversation(id: string): Promise<boolean>
}

export function createAgentConversationStore(database: AppDatabase): AgentConversationStore {
  async function listConversations(options: { postId?: string | null; limit?: number } = {}): Promise<AgentConversationSummary[]> {
    const limit = Math.min(Math.max(options.limit ?? 30, 1), 100)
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

    const filtered = options.postId
      ? baseQuery.where(eq(agentConversations.postId, options.postId))
      : baseQuery

    return filtered
      .groupBy(agentConversations.id)
      .orderBy(desc(agentConversations.updatedAt), desc(agentConversations.id))
      .limit(limit)
  }

  async function getConversation(id: string): Promise<AgentConversationDetail | null> {
    const [row] = await database
      .select()
      .from(agentConversations)
      .where(eq(agentConversations.id, id))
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
    model: string
  }): Promise<AgentConversationSummary> {
    const now = new Date().toISOString()
    const id = input.id ?? randomUUID()
    const title = input.title?.trim() || NEW_CONVERSATION_TITLE
    const linkedPostId = await resolveExistingPostId(database, input.postId)
    const [inserted] = await database
      .insert(agentConversations)
      .values({
        id,
        title,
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
    postId?: string | null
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

      const derived = deriveConversationTitle(input.messages)
      const linkedPostId =
        input.postId !== undefined
          ? await resolveExistingPostId(transaction as unknown as AppDatabase, input.postId)
          : undefined
      let conversationRow = existing

      if (!conversationRow) {
        const [inserted] = await transaction
          .insert(agentConversations)
          .values({
            id: input.conversationId,
            title: derived,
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
    conversationId: string
    model: string
    stepCount: number
    inputTokens: number
    outputTokens: number
    stoppedBy: string
  }): Promise<AgentRunSummary> {
    const now = new Date().toISOString()
    const [inserted] = await database
      .insert(agentRuns)
      .values({
        conversationId: input.conversationId,
        model: input.model,
        stepCount: input.stepCount,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
        stoppedBy: input.stoppedBy,
        createdAt: now,
      })
      .returning()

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

  async function deleteConversation(id: string): Promise<boolean> {
    const deleted = await database
      .delete(agentConversations)
      .where(eq(agentConversations.id, id))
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
