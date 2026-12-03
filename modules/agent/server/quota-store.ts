import { and, desc, eq, sql } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  agentQuotaPolicyInputSchema,
  agentWritingMemoryInputSchema,
  type AgentBlockedIpSummary,
  type AgentPublicIpUsageSummary,
  type AgentQuotaPolicy,
  type AgentQuotaPolicyInput,
  type AgentQuotaStatus,
} from '../model'
import {
  agentBlockedIps,
  agentGlobalUsageDaily,
  agentModels,
  agentProviders,
  agentPublicIpUsageDaily,
  agentQuotaSettings,
} from './schema'

const QUOTA_SETTINGS_KEY = 'default'

export const DEFAULT_AGENT_QUOTA_POLICY: Omit<AgentQuotaPolicy, 'updatedAt'> = {
  publicChatEnabled: false,
  dailyRequestLimit: 500,
  dailyTokenLimit: 500_000,
  maxStepsPerRun: 8,
  cooldownSeconds: 0,
  trippedAt: null,
  trippedReason: null,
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
    trippedAt: row.trippedAt ?? null,
    trippedReason: row.trippedReason ?? null,
    updatedAt: row.updatedAt,
  }
}

export async function countEnabledPublicModels(database: Pick<AppDatabase, 'select'>): Promise<number> {
  const rows = await database
    .select({ id: agentModels.id })
    .from(agentModels)
    .innerJoin(agentProviders, eq(agentModels.providerId, agentProviders.id))
    .where(
      and(
        eq(agentProviders.enabled, true),
        eq(agentModels.enabled, true),
        eq(agentModels.publicEnabled, true),
      ),
    )
  return rows.length
}

export async function getAgentQuotaPolicy(database: AppDatabase): Promise<AgentQuotaPolicy> {
  const [row] = await database
    .select()
    .from(agentQuotaSettings)
    .where(eq(agentQuotaSettings.key, QUOTA_SETTINGS_KEY))
  return mapQuotaPolicyRow(row)
}

/** 读取仅限管理员后台使用的作者写作规范 / 长期记忆（绝不返回给公开访客接口）。 */
export async function getAgentWritingMemory(database: AppDatabase): Promise<string> {
  const [row] = await database
    .select({ writingMemory: agentQuotaSettings.writingMemory })
    .from(agentQuotaSettings)
    .where(eq(agentQuotaSettings.key, QUOTA_SETTINGS_KEY))
  return row?.writingMemory ?? ''
}

/** 保存仅限管理员后台使用的作者写作规范 / 长期记忆，复用单例设置行且不影响公开配额策略。 */
export async function saveAgentWritingMemory(
  database: AppDatabase,
  rawContent: string,
): Promise<string> {
  const normalized = rawContent.replaceAll('\r\n', '\n').trim()
  const parsedResult = agentWritingMemoryInputSchema.safeParse(normalized)
  if (!parsedResult.success) {
    throw new UserFacingError(parsedResult.error.issues[0]?.message ?? '请检查写作记忆内容后再试。')
  }
  const parsed = parsedResult.data
  const now = new Date().toISOString()

  const [saved] = await database
    .insert(agentQuotaSettings)
    .values({
      key: QUOTA_SETTINGS_KEY,
      publicChatEnabled: DEFAULT_AGENT_QUOTA_POLICY.publicChatEnabled,
      dailyRequestLimit: DEFAULT_AGENT_QUOTA_POLICY.dailyRequestLimit,
      dailyTokenLimit: DEFAULT_AGENT_QUOTA_POLICY.dailyTokenLimit,
      maxStepsPerRun: DEFAULT_AGENT_QUOTA_POLICY.maxStepsPerRun,
      cooldownSeconds: DEFAULT_AGENT_QUOTA_POLICY.cooldownSeconds,
      trippedAt: null,
      trippedReason: null,
      writingMemory: parsed,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: agentQuotaSettings.key,
      set: {
        writingMemory: parsed,
        updatedAt: now,
      },
    })
    .returning({ writingMemory: agentQuotaSettings.writingMemory })

  return saved?.writingMemory ?? parsed
}

export async function saveAgentQuotaPolicy(
  database: AppDatabase,
  input: AgentQuotaPolicyInput,
): Promise<AgentQuotaPolicy> {
  const parsedResult = agentQuotaPolicyInputSchema.safeParse({
    cooldownSeconds: 0,
    ...input,
  })
  if (!parsedResult.success) {
    throw new UserFacingError(parsedResult.error.issues[0]?.message ?? '请检查公开 AI 配额策略后再试。')
  }
  const parsed = parsedResult.data

  if (parsed.publicChatEnabled) {
    const publicModelCount = await countEnabledPublicModels(database)
    if (publicModelCount === 0) {
      throw new UserFacingError('公开模型池暂无已启用模型，无法开启公开对话。请先在模型列表中将至少一个模型设为公开。')
    }
  }

  const now = new Date().toISOString()
  // 站长手动保存开启（合闸）或主动关闭时清空旧跳闸状态
  const [saved] = await database
    .insert(agentQuotaSettings)
    .values({
      key: QUOTA_SETTINGS_KEY,
      publicChatEnabled: parsed.publicChatEnabled,
      dailyRequestLimit: parsed.dailyRequestLimit,
      dailyTokenLimit: parsed.dailyTokenLimit,
      maxStepsPerRun: parsed.maxStepsPerRun,
      cooldownSeconds: parsed.cooldownSeconds,
      trippedAt: null,
      trippedReason: null,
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
        trippedAt: null,
        trippedReason: null,
        updatedAt: now,
      },
    })
    .returning()
  return mapQuotaPolicyRow(saved)
}

export async function getTodayGlobalPublicUsage(
  database: AppDatabase,
  now = new Date(),
): Promise<{ usageDate: string; requestCount: number; tokenCount: number }> {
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

export async function getPublicAgentQuotaStatus(
  database: AppDatabase,
  options?: { blocked?: boolean; now?: Date },
): Promise<AgentQuotaStatus> {
  const now = options?.now ?? new Date()
  const policy = await getAgentQuotaPolicy(database)
  const usage = await getTodayGlobalPublicUsage(database, now)

  return {
    enabled: policy.publicChatEnabled,
    blocked: Boolean(options?.blocked),
    tripped: Boolean(policy.trippedAt && !policy.publicChatEnabled),
    trippedAt: policy.trippedAt,
    trippedReason: policy.trippedReason,
    dailyRequestLimit: policy.dailyRequestLimit,
    dailyTokenLimit: policy.dailyTokenLimit,
    usedRequests: usage.requestCount,
    usedTokens: usage.tokenCount,
    remainingRequests: Math.max(0, policy.dailyRequestLimit - usage.requestCount),
    remainingTokens: Math.max(0, policy.dailyTokenLimit - usage.tokenCount),
    cooldownSeconds: policy.cooldownSeconds,
    maxStepsPerRun: policy.maxStepsPerRun,
    resetsAt: getNextUtcMidnightIso(now),
  }
}

/** 兼容旧调用名称，统一返回全站断路器配额状态。 */
export async function getUserAgentQuotaStatus(
  database: AppDatabase,
  _userId: string,
  options?: { blocked?: boolean; now?: Date },
): Promise<AgentQuotaStatus> {
  return getPublicAgentQuotaStatus(database, options)
}

export async function isPublicIpBlocked(database: AppDatabase, clientIp: string): Promise<boolean> {
  const normalized = clientIp.trim().toLowerCase()
  if (!normalized || normalized === 'unknown') return false
  const [row] = await database
    .select({ ip: agentBlockedIps.ip })
    .from(agentBlockedIps)
    .where(eq(agentBlockedIps.ip, normalized))
    .limit(1)
  return Boolean(row)
}

export async function listBlockedPublicIps(database: AppDatabase): Promise<AgentBlockedIpSummary[]> {
  return database
    .select({
      ip: agentBlockedIps.ip,
      reason: agentBlockedIps.reason,
      createdAt: agentBlockedIps.createdAt,
    })
    .from(agentBlockedIps)
    .orderBy(desc(agentBlockedIps.createdAt), agentBlockedIps.ip)
}

export async function blockPublicIp(
  database: AppDatabase,
  ip: string,
  reason = '',
): Promise<AgentBlockedIpSummary> {
  const normalized = ip.trim().toLowerCase()
  if (!normalized || normalized === 'unknown' || !/^[0-9a-f:.]{3,64}$/.test(normalized)) {
    throw new UserFacingError('请输入合法的 IPv4 或 IPv6 地址。')
  }
  const now = new Date().toISOString()
  const cleanReason = reason.trim().slice(0, 200)
  const [saved] = await database
    .insert(agentBlockedIps)
    .values({ ip: normalized, reason: cleanReason, createdAt: now })
    .onConflictDoUpdate({
      target: agentBlockedIps.ip,
      set: { reason: cleanReason, createdAt: now },
    })
    .returning()
  return saved
}

export async function unblockPublicIp(database: AppDatabase, ip: string): Promise<boolean> {
  const normalized = ip.trim().toLowerCase()
  const deleted = await database
    .delete(agentBlockedIps)
    .where(eq(agentBlockedIps.ip, normalized))
    .returning({ ip: agentBlockedIps.ip })
  return deleted.length > 0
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

  const blockedRows = await database.select({ ip: agentBlockedIps.ip }).from(agentBlockedIps)
  const blockedSet = new Set(blockedRows.map(item => item.ip))

  return rows.map(row => ({
    clientIp: row.clientIp,
    requestCount: row.requestCount,
    tokenCount: row.tokenCount,
    lastSeenAt: row.lastSeenAt,
    blocked: blockedSet.has(row.clientIp),
  }))
}

export async function resetTodayPublicUsage(
  database: AppDatabase,
  options?: { reenable?: boolean; now?: Date },
): Promise<AgentQuotaPolicy> {
  const now = options?.now ?? new Date()
  const usageDate = getUtcUsageDateKey(now)
  const nowIso = now.toISOString()

  if (options?.reenable) {
    const publicModelCount = await countEnabledPublicModels(database)
    if (publicModelCount === 0) {
      throw new UserFacingError('公开模型池暂无已启用模型，无法重新合闸开启公开对话。')
    }
  }

  await database
    .insert(agentGlobalUsageDaily)
    .values({ usageDate, requestCount: 0, tokenCount: 0, updatedAt: nowIso })
    .onConflictDoUpdate({
      target: agentGlobalUsageDaily.usageDate,
      set: { requestCount: 0, tokenCount: 0, updatedAt: nowIso },
    })

  if (options?.reenable) {
    const current = await getAgentQuotaPolicy(database)
    return saveAgentQuotaPolicy(database, {
      publicChatEnabled: true,
      dailyRequestLimit: current.dailyRequestLimit,
      dailyTokenLimit: current.dailyTokenLimit,
      maxStepsPerRun: current.maxStepsPerRun,
      cooldownSeconds: current.cooldownSeconds,
    })
  }

  return getAgentQuotaPolicy(database)
}

async function tripCircuitBreaker(
  database: AppDatabase,
  reason: string,
  nowIso: string,
): Promise<void> {
  const current = await getAgentQuotaPolicy(database)
  await database
    .insert(agentQuotaSettings)
    .values({
      key: QUOTA_SETTINGS_KEY,
      publicChatEnabled: false,
      dailyRequestLimit: current.dailyRequestLimit,
      dailyTokenLimit: current.dailyTokenLimit,
      maxStepsPerRun: current.maxStepsPerRun,
      cooldownSeconds: current.cooldownSeconds,
      trippedAt: nowIso,
      trippedReason: reason,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: agentQuotaSettings.key,
      set: {
        publicChatEnabled: false,
        trippedAt: nowIso,
        trippedReason: reason,
        updatedAt: nowIso,
      },
    })
}

export type PublicCircuitCheckResult =
  | {
      ok: true
      usageDate: string
      policy: AgentQuotaPolicy
    }
  | {
      ok: false
      reason: 'disabled' | 'blocked_ip' | 'circuit_tripped'
      status: 403 | 503
      message: string
    }

/**
 * 断路器入口校验：无 90s 行锁、无单 IP 频率限制、免登录直通。
 * 仅拦截：关闭态、黑名单 IP，以及全站当日请求/Token 总预算触顶（触顶瞬间自动跳闸关停公开服务）。
 */
export async function checkAndRecordPublicRequest(
  database: AppDatabase,
  clientIp: string,
  now = new Date(),
): Promise<PublicCircuitCheckResult> {
  const nowIso = now.toISOString()
  const usageDate = getUtcUsageDateKey(now)
  const normalizedIp = clientIp.trim().toLowerCase() || 'unknown'

  if (await isPublicIpBlocked(database, normalizedIp)) {
    return {
      ok: false,
      reason: 'blocked_ip',
      status: 403,
      message: '当前来源已被站点限制访问公开 AI 助手。',
    }
  }

  const policy = await getAgentQuotaPolicy(database)
  if (!policy.publicChatEnabled) {
    return {
      ok: false,
      reason: 'disabled',
      status: 503,
      message: policy.trippedAt
        ? '站点公开 AI 今日已触发安全预算熔断保护，暂已停止服务。'
        : '站点暂未开启公开 AI 对话。',
    }
  }

  const [updatedGlobal] = await database
    .insert(agentGlobalUsageDaily)
    .values({
      usageDate,
      requestCount: 1,
      tokenCount: 0,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: agentGlobalUsageDaily.usageDate,
      set: {
        requestCount: sql`${agentGlobalUsageDaily.requestCount} + 1`,
        updatedAt: nowIso,
      },
    })
    .returning()

  await database
    .insert(agentPublicIpUsageDaily)
    .values({
      usageDate,
      clientIp: normalizedIp,
      requestCount: 1,
      tokenCount: 0,
      lastSeenAt: nowIso,
    })
    .onConflictDoUpdate({
      target: [agentPublicIpUsageDaily.usageDate, agentPublicIpUsageDaily.clientIp],
      set: {
        requestCount: sql`${agentPublicIpUsageDaily.requestCount} + 1`,
        lastSeenAt: nowIso,
      },
    })

  if (updatedGlobal.requestCount > policy.dailyRequestLimit) {
    await tripCircuitBreaker(
      database,
      `全站每日请求数达到熔断阈值（${policy.dailyRequestLimit} 次）`,
      nowIso,
    )
    return {
      ok: false,
      reason: 'circuit_tripped',
      status: 503,
      message: '站点公开 AI 今日总预算已触发熔断保护，服务已自动暂停。',
    }
  }

  if (updatedGlobal.tokenCount >= policy.dailyTokenLimit) {
    await tripCircuitBreaker(
      database,
      `全站每日 Token 消耗达到熔断阈值（${policy.dailyTokenLimit}）`,
      nowIso,
    )
    return {
      ok: false,
      reason: 'circuit_tripped',
      status: 503,
      message: '站点公开 AI 今日 Token 总预算已触发熔断保护，服务已自动暂停。',
    }
  }

  return {
    ok: true,
    usageDate,
    policy,
  }
}

/**
 * 在 `onStepEnd` 中实时增量落盘每一步的 Token 消耗（全站 + 来源 IP），
 * 一旦触达全站 Token 阈值立即跳闸关停 `publicChatEnabled`，避免超时强杀导致漏记与失控账单。
 */
export async function recordIncrementalPublicTokens(
  database: AppDatabase,
  input: {
    usageDate: string
    clientIp: string
    inputTokens?: number
    outputTokens?: number
    now?: Date
  },
): Promise<{ addedTokens: number; tripped: boolean }> {
  const addedTokens =
    Math.max(0, Math.trunc(input.inputTokens ?? 0)) + Math.max(0, Math.trunc(input.outputTokens ?? 0))
  if (addedTokens <= 0) return { addedTokens: 0, tripped: false }

  const now = input.now ?? new Date()
  const nowIso = now.toISOString()
  const currentUtcDate = getUtcUsageDateKey(now)
  const normalizedIp = input.clientIp.trim().toLowerCase() || 'unknown'

  const [updatedGlobal] = await database
    .insert(agentGlobalUsageDaily)
    .values({
      usageDate: input.usageDate,
      requestCount: 0,
      tokenCount: addedTokens,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: agentGlobalUsageDaily.usageDate,
      set: {
        tokenCount: sql`${agentGlobalUsageDaily.tokenCount} + ${addedTokens}`,
        updatedAt: nowIso,
      },
    })
    .returning()

  await database
    .insert(agentPublicIpUsageDaily)
    .values({
      usageDate: input.usageDate,
      clientIp: normalizedIp,
      requestCount: 0,
      tokenCount: addedTokens,
      lastSeenAt: nowIso,
    })
    .onConflictDoUpdate({
      target: [agentPublicIpUsageDaily.usageDate, agentPublicIpUsageDaily.clientIp],
      set: {
        tokenCount: sql`${agentPublicIpUsageDaily.tokenCount} + ${addedTokens}`,
        lastSeenAt: nowIso,
      },
    })

  // 仅当本次记账仍属于当前 UTC 自然日时触发断路器跳闸，防止跨 UTC 零点请求用昨日累计量误关今日服务
  const policy = await getAgentQuotaPolicy(database)
  if (
    input.usageDate === currentUtcDate &&
    policy.publicChatEnabled &&
    updatedGlobal.tokenCount >= policy.dailyTokenLimit
  ) {
    await tripCircuitBreaker(
      database,
      `全站每日 Token 消耗达到熔断阈值（${policy.dailyTokenLimit}）`,
      nowIso,
    )
    return { addedTokens, tripped: true }
  }

  return { addedTokens, tripped: false }
}
