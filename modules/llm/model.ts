import { z } from 'zod'

export const LLM_PROTOCOLS = ['openai-responses', 'openai-chat', 'anthropic', 'google'] as const
export type LlmProtocol = (typeof LLM_PROTOCOLS)[number]

export const DEFAULT_LLM_PROTOCOL: LlmProtocol = 'openai-responses'

function isValidOptionalHttpUrl(value: string) {
  if (!value) return true
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export const llmProviderInputSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, { error: '请填写供应商名称。' }).max(80),
  protocol: z.enum(LLM_PROTOCOLS),
  baseUrl: z
    .string()
    .trim()
    .max(500)
    .default('')
    .refine(isValidOptionalHttpUrl, { error: 'Base URL 必须是合法的 http:// 或 https:// 地址。' }),
  apiKey: z.string().trim().max(500).optional(),
  enabled: z.boolean().default(true),
}).strict()

export type LlmProviderInput = z.infer<typeof llmProviderInputSchema>

export const llmModelInputSchema = z.object({
  id: z.string().uuid().optional(),
  providerId: z.string().uuid(),
  modelId: z.string().trim().min(1, { error: '请填写模型 ID。' }).max(160),
  label: z.string().trim().max(160).default(''),
  isReasoning: z.boolean().default(false),
  isDefault: z.boolean().default(false),
  enabled: z.boolean().default(true),
  publicEnabled: z.boolean().default(false),
  sortOrder: z.number().int().min(0).default(0),
}).strict()

export type LlmModelInput = z.infer<typeof llmModelInputSchema>

/** 仅用于模型策略页等非凭据界面的最小供应商摘要（不包含 Base URL 与 API Key 掩码）。 */
export type LlmProviderSummary = {
  id: string
  name: string
  enabled: boolean
}

export type LlmProviderPublic = {
  id: string
  name: string
  protocol: LlmProtocol
  baseUrl: string
  hasApiKey: boolean
  apiKeyMask: string
  enabled: boolean
  createdAt: string
  updatedAt: string
}

export type LlmModelConfig = {
  id: string
  providerId: string
  providerName: string
  protocol: LlmProtocol
  modelId: string
  label: string
  isReasoning: boolean
  isDefault: boolean
  enabled: boolean
  publicEnabled: boolean
  sortOrder: number
  createdAt: string
}

/** 对话抽屉模型选择器使用的已启用模型脱敏视图（绝不包含供应商密钥或底层 URL）。 */
export type LlmModelOption = {
  id: string
  providerId: string
  providerName: string
  protocol: LlmProtocol
  modelId: string
  label: string
  isReasoning: boolean
  isDefault: boolean
  publicEnabled?: boolean
}
