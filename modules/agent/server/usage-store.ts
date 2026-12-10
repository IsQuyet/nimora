import { desc, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { listBlockedIps } from '@/modules/auth/server/ip-controls'
import type { AgentPublicIpUsageSummary, AgentRunSummary } from '../model'
import { agentGlobalUsageDaily, agentPublicIpUsageDaily, agentRuns } from './schema'

export function getUtcUsageDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10)
}

export function getNextUtcMidnightIso(date = new Date()): string {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1)).toISOString()
}

export type GlobalDailyUsageSnapshot = {
  usageDate: string
  requestCount: number
  tokenCount: number
}

export async function getTodayGlobalPublicUsage(
  database: AppDatabase,
  now = new Date(),
): Promise<GlobalDailyUsageSnapshot> {
  const usageDate = getUtcUsageDateKey(now)
  const [row] = await database
    .select()
    .from(agentGlobalUsageDaily)
    .where(eq(agentGlobalUsageDaily.usageDate, usageDate))
  return {
    usageDate,
    requestCount: row?.requestCount ?? 0,
    tokenCount: row?.tokenCount ?? 0,
  }
}

export async function incrementPublicRequestUsage(
  database: AppDatabase,
  input: {
    usageDate: string
    clientIp: string
    nowIso: string
  },
): Promise<{ requestCount: number; tokenCount: number }> {
  const [updatedGlobal] = await database
    .insert(agentGlobalUsageDaily)
    .values({
      usageDate: input.usageDate,
      requestCount: 1,
      tokenCount: 0,
      updatedAt: input.nowIso,
    })
    .onConflictDoUpdate({
      target: agentGlobalUsageDaily.usageDate,
      set: {
        requestCount: sql`${agentGlobalUsageDaily.requestCount} + 1`,
        updatedAt: input.nowIso,
      },
    })
    .returning()

  await database
    .insert(agentPublicIpUsageDaily)
    .values({
      usageDate: input.usageDate,
      clientIp: input.clientIp,
      requestCount: 1,
      tokenCount: 0,
      lastSeenAt: input.nowIso,
    })
    .onConflictDoUpdate({
      target: [agentPublicIpUsageDaily.usageDate, agentPublicIpUsageDaily.clientIp],
      set: {
        requestCount: sql`${agentPublicIpUsageDaily.requestCount} + 1`,
        lastSeenAt: input.nowIso,
      },
    })

  return {
    requestCount: updatedGlobal.requestCount,
    tokenCount: updatedGlobal.tokenCount,
  }
}

export async function incrementPublicTokenUsage(
  database: AppDatabase,
  input: {
    usageDate: string
    clientIp: string
    addedTokens: number
    nowIso: string
  },
): Promise<{ requestCount: number; tokenCount: number }> {
  const [updatedGlobal] = await database
    .insert(agentGlobalUsageDaily)
    .values({
      usageDate: input.usageDate,
      requestCount: 0,
      tokenCount: input.addedTokens,
      updatedAt: input.nowIso,
    })
    .onConflictDoUpdate({
      target: agentGlobalUsageDaily.usageDate,
      set: {
        tokenCount: sql`${agentGlobalUsageDaily.tokenCount} + ${input.addedTokens}`,
        updatedAt: input.nowIso,
      },
    })
    .returning()

  await database
    .insert(agentPublicIpUsageDaily)
    .values({
      usageDate: input.usageDate,
      clientIp: input.clientIp,
      requestCount: 0,
      tokenCount: input.addedTokens,
      lastSeenAt: input.nowIso,
    })
    .onConflictDoUpdate({
      target: [agentPublicIpUsageDaily.usageDate, agentPublicIpUsageDaily.clientIp],
      set: {
        tokenCount: sql`${agentPublicIpUsageDaily.tokenCount} + ${input.addedTokens}`,
        lastSeenAt: input.nowIso,
      },
    })

  return {
    requestCount: updatedGlobal.requestCount,
    tokenCount: updatedGlobal.tokenCount,
  }
}

export async function resetTodayGlobalPublicUsage(
  database: AppDatabase,
  now = new Date(),
): Promise<void> {
  const usageDate = getUtcUsageDateKey(now)
  const nowIso = now.toISOString()
  await database
    .insert(agentGlobalUsageDaily)
    .values({ usageDate, requestCount: 0, tokenCount: 0, updatedAt: nowIso })
    .onConflictDoUpdate({
      target: agentGlobalUsageDaily.usageDate,
      set: { requestCount: 0, tokenCount: 0, updatedAt: nowIso },
    })
}

export async function listTopPublicIps(
  database: AppDatabase,
  options?: { now?: Date; limit?: number },
): Promise<AgentPublicIpUsageSummary[]> {
  const usageDate = getUtcUsageDateKey(options?.now ?? new Date())
  const limit = Math.min(Math.max(options?.limit ?? 20, 1), 100)
  const rows = await database
    .select()
    .from(agentPublicIpUsageDaily)
    .where(eq(agentPublicIpUsageDaily.usageDate, usageDate))
    .orderBy(desc(agentPublicIpUsageDaily.tokenCount), desc(agentPublicIpUsageDaily.requestCount))
    .limit(limit)

  const blockedRows = await listBlockedIps(database)
  const blockedSet = new Set(blockedRows.map(item => item.ip))

  return rows.map(row => ({
    clientIp: row.clientIp,
    requestCount: row.requestCount,
    tokenCount: row.tokenCount,
    lastSeenAt: row.lastSeenAt,
    blocked: blockedSet.has(row.clientIp),
  }))
}

export async function listRecentAgentRuns(
  database: AppDatabase,
  limit = 20,
): Promise<Array<AgentRunSummary & { conversationId: string }>> {
  const boundedLimit = Math.min(Math.max(limit, 1), 100)
  return database
    .select({
      id: agentRuns.id,
      conversationId: agentRuns.conversationId,
      model: agentRuns.model,
      stepCount: agentRuns.stepCount,
      inputTokens: agentRuns.inputTokens,
      outputTokens: agentRuns.outputTokens,
      stoppedBy: agentRuns.stoppedBy,
      createdAt: agentRuns.createdAt,
    })
    .from(agentRuns)
    .orderBy(desc(agentRuns.id))
    .limit(boundedLimit)
}
