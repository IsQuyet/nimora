import { eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  getNextUtcMidnightIso,
  getTodayGlobalPublicUsage,
  getUtcUsageDateKey,
  incrementPublicRequestUsage,
  incrementPublicTokenUsage,
  listRecentAgentRuns,
  resetTodayGlobalPublicUsage,
} from '@/modules/agent/server/usage-store'
import { isIpBlocked } from '@/modules/auth/server/ip-controls'
import { countEnabledPublicModels } from '@/modules/llm/server/runtime'
import {
  agentPublicPolicyInputSchema,
  agentWritingMemoryInputSchema,
  DEFAULT_AGENT_PUBLIC_POLICY,
  type AgentPolicySettingsData,
  type AgentPublicPolicy,
  type AgentPublicPolicyInput,
  type AgentQuotaStatus,
} from '../model'
import { agentPublicPolicy, agentWritingMemory } from './schema'

const POLICY_SINGLETON_KEY = 'default'
const WRITING_MEMORY_KEY = 'default'

function mapPublicPolicyRow(row: typeof agentPublicPolicy.$inferSelect | undefined): AgentPublicPolicy {
  if (!row) {
    return {
      ...DEFAULT_AGENT_PUBLIC_POLICY,
      updatedAt: '',
    }
  }
  return {
    publicChatEnabled: row.publicChatEnabled,
    dailyRequestLimit: row.dailyRequestLimit,
    dailyTokenLimit: row.dailyTokenLimit,
    maxStepsPerRun: row.maxStepsPerRun,
    trippedAt: row.trippedAt ?? null,
    trippedReason: row.trippedReason ?? null,
    updatedAt: row.updatedAt,
  }
}

export async function getAgentPublicPolicy(database: AppDatabase): Promise<AgentPublicPolicy> {
  const [row] = await database
    .select()
    .from(agentPublicPolicy)
    .where(eq(agentPublicPolicy.key, POLICY_SINGLETON_KEY))
  return mapPublicPolicyRow(row)
}

/** 读取仅限管理员后台使用的作者写作规范 / 长期记忆（绝不返回给公开访客接口）。 */
export async function getAgentWritingMemory(database: AppDatabase): Promise<string> {
  const [row] = await database
    .select({ content: agentWritingMemory.content })
    .from(agentWritingMemory)
    .where(eq(agentWritingMemory.key, WRITING_MEMORY_KEY))
  return row?.content ?? ''
}

/** 保存仅限管理员后台使用的作者写作规范 / 长期记忆（独立表存储，不耦合公开配额策略）。 */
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
    .insert(agentWritingMemory)
    .values({
      key: WRITING_MEMORY_KEY,
      content: parsed,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: agentWritingMemory.key,
      set: {
        content: parsed,
        updatedAt: now,
      },
    })
    .returning({ content: agentWritingMemory.content })

  return saved?.content ?? parsed
}

export async function saveAgentPublicPolicy(
  database: AppDatabase,
  input: AgentPublicPolicyInput,
): Promise<AgentPublicPolicy> {
  const parsedResult = agentPublicPolicyInputSchema.safeParse(input)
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
    .insert(agentPublicPolicy)
    .values({
      key: POLICY_SINGLETON_KEY,
      publicChatEnabled: parsed.publicChatEnabled,
      dailyRequestLimit: parsed.dailyRequestLimit,
      dailyTokenLimit: parsed.dailyTokenLimit,
      maxStepsPerRun: parsed.maxStepsPerRun,
      trippedAt: null,
      trippedReason: null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: agentPublicPolicy.key,
      set: {
        publicChatEnabled: parsed.publicChatEnabled,
        dailyRequestLimit: parsed.dailyRequestLimit,
        dailyTokenLimit: parsed.dailyTokenLimit,
        maxStepsPerRun: parsed.maxStepsPerRun,
        trippedAt: null,
        trippedReason: null,
        updatedAt: now,
      },
    })
    .returning()
  return mapPublicPolicyRow(saved)
}

export async function getPublicAgentQuotaStatus(
  database: AppDatabase,
  options?: { blocked?: boolean; now?: Date },
): Promise<AgentQuotaStatus> {
  const now = options?.now ?? new Date()
  const policy = await getAgentPublicPolicy(database)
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
    maxStepsPerRun: policy.maxStepsPerRun,
    resetsAt: getNextUtcMidnightIso(now),
  }
}

export async function getAgentPolicySettingsData(
  database: AppDatabase,
): Promise<AgentPolicySettingsData> {
  // 顺序读取以兼容 PGlite 单连接串行约束
  const policy = await getAgentPublicPolicy(database)
  const writingMemory = await getAgentWritingMemory(database)
  const todayGlobalUsage = await getTodayGlobalPublicUsage(database)
  const recentRuns = await listRecentAgentRuns(database, 20)
  return {
    policy,
    writingMemory,
    todayGlobalUsage,
    recentRuns,
  }
}

export async function resetTodayPublicUsage(
  database: AppDatabase,
  options?: { reenable?: boolean; now?: Date },
): Promise<AgentPublicPolicy> {
  const now = options?.now ?? new Date()

  if (options?.reenable) {
    const publicModelCount = await countEnabledPublicModels(database)
    if (publicModelCount === 0) {
      throw new UserFacingError('公开模型池暂无已启用模型，无法重新合闸开启公开对话。')
    }
  }

  await resetTodayGlobalPublicUsage(database, now)

  if (options?.reenable) {
    const current = await getAgentPublicPolicy(database)
    return saveAgentPublicPolicy(database, {
      publicChatEnabled: true,
      dailyRequestLimit: current.dailyRequestLimit,
      dailyTokenLimit: current.dailyTokenLimit,
      maxStepsPerRun: current.maxStepsPerRun,
    })
  }

  return getAgentPublicPolicy(database)
}

async function tripCircuitBreaker(
  database: AppDatabase,
  reason: string,
  nowIso: string,
): Promise<void> {
  const current = await getAgentPublicPolicy(database)
  await database
    .insert(agentPublicPolicy)
    .values({
      key: POLICY_SINGLETON_KEY,
      publicChatEnabled: false,
      dailyRequestLimit: current.dailyRequestLimit,
      dailyTokenLimit: current.dailyTokenLimit,
      maxStepsPerRun: current.maxStepsPerRun,
      trippedAt: nowIso,
      trippedReason: reason,
      updatedAt: nowIso,
    })
    .onConflictDoUpdate({
      target: agentPublicPolicy.key,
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
      policy: AgentPublicPolicy
    }
  | {
      ok: false
      reason: 'disabled' | 'blocked_ip' | 'circuit_tripped'
      status: 403 | 503
      message: string
    }

/**
 * 断路器入口校验：仅拦截关闭态、黑名单 IP，以及全站当日请求/Token 总预算触顶（触顶瞬间自动跳闸关停公开服务）。
 */
export async function checkAndRecordPublicRequest(
  database: AppDatabase,
  clientIp: string,
  now = new Date(),
): Promise<PublicCircuitCheckResult> {
  const nowIso = now.toISOString()
  const usageDate = getUtcUsageDateKey(now)
  const normalizedIp = clientIp.trim().toLowerCase() || 'unknown'

  if (await isIpBlocked(database, normalizedIp)) {
    return {
      ok: false,
      reason: 'blocked_ip',
      status: 403,
      message: '当前来源已被站点限制访问公开 AI 助手。',
    }
  }

  const policy = await getAgentPublicPolicy(database)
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

  const updatedGlobal = await incrementPublicRequestUsage(database, {
    usageDate,
    clientIp: normalizedIp,
    nowIso,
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
 * 一旦触达全站 Token 阈值立即跳闸关停 `publicChatEnabled`。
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

  const updatedGlobal = await incrementPublicTokenUsage(database, {
    usageDate: input.usageDate,
    clientIp: normalizedIp,
    addedTokens,
    nowIso,
  })

  // 仅当本次记账仍属于当前 UTC 自然日时触发断路器跳闸，防止跨 UTC 零点请求用昨日累计量误关今日服务
  const policy = await getAgentPublicPolicy(database)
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
