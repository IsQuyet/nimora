import { and, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { userControls } from '@/modules/auth/server/schema'
import {
  agentQuotaPolicyInputSchema,
  type AgentQuotaPolicy,
  type AgentQuotaPolicyInput,
  type AgentQuotaStatus,
} from '../model'
import { agentQuotaSettings, agentUsageDaily } from './schema'

const QUOTA_SETTINGS_KEY = 'default'
const IN_FLIGHT_LOCK_MS = 90 * 1000

export const DEFAULT_AGENT_QUOTA_POLICY: AgentQuotaPolicyInput = {
  publicChatEnabled: false,
  dailyRequestLimit: 20,
  dailyTokenLimit: 50_000,
  maxStepsPerRun: 8,
  cooldownSeconds: 5,
}

export function getUtcUsageDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10)
}

export function getNextUtcMidnightIso(date = new Date()): string {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1)).toISOString()
}

function mapQuotaPolicyRow(row: typeof agentQuotaSettings.$inferSelect | undefined): AgentQuotaPolicy {
  if (!row) {
    return {
      ...DEFAULT_AGENT_QUOTA_POLICY,
      updatedAt: '',
    }
  }
  return {
    publicChatEnabled: row.publicChatEnabled,
    dailyRequestLimit: row.dailyRequestLimit,
    dailyTokenLimit: row.dailyTokenLimit,
    maxStepsPerRun: row.maxStepsPerRun,
    cooldownSeconds: row.cooldownSeconds,
    updatedAt: row.updatedAt,
  }
}

export async function getAgentQuotaPolicy(database: AppDatabase): Promise<AgentQuotaPolicy> {
  const [row] = await database
    .select()
    .from(agentQuotaSettings)
    .where(eq(agentQuotaSettings.key, QUOTA_SETTINGS_KEY))
  return mapQuotaPolicyRow(row)
}

export async function saveAgentQuotaPolicy(
  database: AppDatabase,
  input: AgentQuotaPolicyInput,
): Promise<AgentQuotaPolicy> {
  const parsed = agentQuotaPolicyInputSchema.parse(input)
  const now = new Date().toISOString()
  const [saved] = await database
    .insert(agentQuotaSettings)
    .values({
      key: QUOTA_SETTINGS_KEY,
      publicChatEnabled: parsed.publicChatEnabled,
      dailyRequestLimit: parsed.dailyRequestLimit,
      dailyTokenLimit: parsed.dailyTokenLimit,
      maxStepsPerRun: parsed.maxStepsPerRun,
      cooldownSeconds: parsed.cooldownSeconds,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: agentQuotaSettings.key,
      set: {
        publicChatEnabled: parsed.publicChatEnabled,
        dailyRequestLimit: parsed.dailyRequestLimit,
        dailyTokenLimit: parsed.dailyTokenLimit,
        maxStepsPerRun: parsed.maxStepsPerRun,
        cooldownSeconds: parsed.cooldownSeconds,
        updatedAt: now,
      },
    })
    .returning()
  return mapQuotaPolicyRow(saved)
}

export async function getUserAgentQuotaStatus(
  database: AppDatabase,
  userId: string,
  options?: { blocked?: boolean; now?: Date },
): Promise<AgentQuotaStatus> {
  const now = options?.now ?? new Date()
  const usageDate = getUtcUsageDateKey(now)
  const [policy, [usage], [control]] = await Promise.all([
    getAgentQuotaPolicy(database),
    database
      .select()
      .from(agentUsageDaily)
      .where(and(eq(agentUsageDaily.userId, userId), eq(agentUsageDaily.usageDate, usageDate))),
    options?.blocked !== undefined
      ? Promise.resolve([undefined])
      : database.select().from(userControls).where(eq(userControls.userId, userId)),
  ])

  const blocked = options?.blocked ?? control?.status === 'blocked'
  const usedRequests = usage?.requestCount ?? 0
  const usedTokens = usage?.tokenCount ?? 0

  return {
    enabled: policy.publicChatEnabled,
    blocked,
    dailyRequestLimit: policy.dailyRequestLimit,
    dailyTokenLimit: policy.dailyTokenLimit,
    usedRequests,
    usedTokens,
    remainingRequests: Math.max(0, policy.dailyRequestLimit - usedRequests),
    remainingTokens: Math.max(0, policy.dailyTokenLimit - usedTokens),
    cooldownSeconds: policy.cooldownSeconds,
    maxStepsPerRun: policy.maxStepsPerRun,
    resetsAt: getNextUtcMidnightIso(now),
  }
}

export type QuotaReservationResult =
  | {
      ok: true
      usageDate: string
      policy: AgentQuotaPolicy
    }
  | {
      ok: false
      reason: 'disabled' | 'blocked' | 'in_flight' | 'cooldown' | 'request_limit' | 'token_limit'
      status: 403 | 429 | 503
      message: string
      retryAfterSeconds?: number
    }

/**
 * 原子校验并占用一次公开 Agent 调用配额与单并发短锁（PostgreSQL 行锁 + 90 秒 TTL）。
 */
export async function reserveAgentQuotaSlot(
  database: AppDatabase,
  userId: string,
  now = new Date(),
): Promise<QuotaReservationResult> {
  const nowMs = now.getTime()
  const nowIso = now.toISOString()
  const usageDate = getUtcUsageDateKey(now)

  return database.transaction(async tx => {
    const [control] = await tx
      .select()
      .from(userControls)
      .where(eq(userControls.userId, userId))

    if (control?.status === 'blocked') {
      return {
        ok: false,
        reason: 'blocked',
        status: 403,
        message: '你的账号已被限制使用站内 AI 助手。',
      }
    }

    const [policyRow] = await tx
      .select()
      .from(agentQuotaSettings)
      .where(eq(agentQuotaSettings.key, QUOTA_SETTINGS_KEY))
    const policy = mapQuotaPolicyRow(policyRow)

    if (!policy.publicChatEnabled) {
      return {
        ok: false,
        reason: 'disabled',
        status: 503,
        message: '站点暂未开启访客 AI 对话。',
      }
    }

    await tx
      .insert(agentUsageDaily)
      .values({
        userId,
        usageDate,
        requestCount: 0,
        tokenCount: 0,
        inFlightUntil: null,
        lastRequestAt: null,
        updatedAt: nowIso,
      })
      .onConflictDoNothing()

    const [row] = await tx
      .select()
      .from(agentUsageDaily)
      .where(and(eq(agentUsageDaily.userId, userId), eq(agentUsageDaily.usageDate, usageDate)))
      .for('update')

    if (!row) {
      return {
        ok: false,
        reason: 'disabled',
        status: 503,
        message: '无法初始化每日配额记录，请稍后重试。',
      }
    }

    const inFlightMs = row.inFlightUntil ? Date.parse(row.inFlightUntil) : Number.NaN
    if (Number.isFinite(inFlightMs) && inFlightMs > nowMs) {
      const retryAfterSeconds = Math.max(1, Math.ceil((inFlightMs - nowMs) / 1000))
      return {
        ok: false,
        reason: 'in_flight',
        status: 429,
        message: '上一条对话仍在生成中，请等待当前回复完成后再发送。',
        retryAfterSeconds,
      }
    }

    if (policy.cooldownSeconds > 0 && row.lastRequestAt) {
      const lastRequestMs = Date.parse(row.lastRequestAt)
      const cooldownMs = policy.cooldownSeconds * 1000
      if (Number.isFinite(lastRequestMs) && nowMs - lastRequestMs < cooldownMs) {
        const retryAfterSeconds = Math.max(1, Math.ceil((cooldownMs - (nowMs - lastRequestMs)) / 1000))
        return {
          ok: false,
          reason: 'cooldown',
          status: 429,
          message: `发送过快，请在 ${retryAfterSeconds} 秒后再试。`,
          retryAfterSeconds,
        }
      }
    }

    if (row.requestCount >= policy.dailyRequestLimit) {
      return {
        ok: false,
        reason: 'request_limit',
        status: 429,
        message: `今日对话次数已达上限（${policy.dailyRequestLimit} 次），UTC 零点重置。`,
      }
    }

    if (row.tokenCount >= policy.dailyTokenLimit) {
      return {
        ok: false,
        reason: 'token_limit',
        status: 429,
        message: `今日 Token 配额已达上限（${policy.dailyTokenLimit}），UTC 零点重置。`,
      }
    }

    const lockUntilIso = new Date(nowMs + IN_FLIGHT_LOCK_MS).toISOString()
    await tx
      .update(agentUsageDaily)
      .set({
        requestCount: row.requestCount + 1,
        inFlightUntil: lockUntilIso,
        lastRequestAt: nowIso,
        updatedAt: nowIso,
      })
      .where(and(eq(agentUsageDaily.userId, userId), eq(agentUsageDaily.usageDate, usageDate)))

    return {
      ok: true,
      usageDate,
      policy,
    }
  })
}

/**
 * 在请求结束、客户端断开或上游报错后释放并发锁并结算 Token 消耗。
 */
export async function settleAgentQuotaUsage(
  database: AppDatabase,
  input: {
    userId: string
    usageDate: string
    inputTokens?: number
    outputTokens?: number
    refundRequest?: boolean
    now?: Date
  },
): Promise<void> {
  const nowIso = (input.now ?? new Date()).toISOString()
  const addedTokens =
    Math.max(0, Math.trunc(input.inputTokens ?? 0)) + Math.max(0, Math.trunc(input.outputTokens ?? 0))

  await database
    .update(agentUsageDaily)
    .set({
      inFlightUntil: null,
      tokenCount: sql`${agentUsageDaily.tokenCount} + ${addedTokens}`,
      requestCount: input.refundRequest
        ? sql`GREATEST(0, ${agentUsageDaily.requestCount} - 1)`
        : agentUsageDaily.requestCount,
      updatedAt: nowIso,
    })
    .where(and(eq(agentUsageDaily.userId, input.userId), eq(agentUsageDaily.usageDate, input.usageDate)))
}
