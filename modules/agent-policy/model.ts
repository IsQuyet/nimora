import { z } from 'zod'
import { AGENT_MAX_STEPS_GUARD, type AgentQuotaStatus, type AgentRunSummary } from '@/modules/agent/model'

export type { AgentQuotaStatus }

export const AGENT_WRITING_MEMORY_MAX_CHARS = 4_000

export const agentWritingMemoryInputSchema = z
  .string()
  .max(AGENT_WRITING_MEMORY_MAX_CHARS, `写作规范最长不超过 ${AGENT_WRITING_MEMORY_MAX_CHARS} 字符。`)

export const agentPublicPolicyInputSchema = z.object({
  publicChatEnabled: z.boolean(),
  dailyRequestLimit: z.number().int().min(1).max(100000),
  dailyTokenLimit: z.number().int().min(1000).max(50000000),
  maxStepsPerRun: z.number().int().min(1).max(AGENT_MAX_STEPS_GUARD),
}).strict()

export type AgentPublicPolicyInput = z.input<typeof agentPublicPolicyInputSchema>

export type AgentPublicPolicy = {
  publicChatEnabled: boolean
  dailyRequestLimit: number
  dailyTokenLimit: number
  maxStepsPerRun: number
  trippedAt: string | null
  trippedReason: string | null
  updatedAt: string
}

export const DEFAULT_AGENT_PUBLIC_POLICY: Omit<AgentPublicPolicy, 'updatedAt'> = {
  publicChatEnabled: false,
  dailyRequestLimit: 500,
  dailyTokenLimit: 500_000,
  maxStepsPerRun: 8,
  trippedAt: null,
  trippedReason: null,
}

export type AgentPolicySettingsData = {
  policy: AgentPublicPolicy
  writingMemory: string
  todayGlobalUsage: {
    usageDate: string
    requestCount: number
    tokenCount: number
  }
  recentRuns: Array<AgentRunSummary & { conversationId: string }>
}
