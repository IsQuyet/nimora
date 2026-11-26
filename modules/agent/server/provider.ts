import 'server-only'
import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import type { LanguageModel } from 'ai'
import {
  DEFAULT_AGENT_MODELS,
  DEFAULT_AGENT_PROTOCOL,
  type AgentProtocol,
} from '../model'

export type AgentEnvironment = Readonly<Record<string, string | undefined>>

export type AgentProviderConfig = {
  protocol: AgentProtocol
  apiKey?: string
  baseURL?: string
  defaultModel: string
}

export type AgentModelsDiscovery = {
  protocol: AgentProtocol
  defaultModel: string
  models: string[]
  fetched: boolean
  error?: string
}

const DEFAULT_BASE_URLS: Record<AgentProtocol, string> = {
  'openai-responses': 'https://api.openai.com/v1',
  'openai-chat': 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta',
}

/** 将环境变量里的协议名归一化为受支持的四类消息格式，保留 openai 作为 openai-responses 的简写。 */
export function normalizeAgentProtocol(value?: string): AgentProtocol {
  const normalized = value?.trim().toLowerCase()
  if (!normalized || normalized === 'openai' || normalized === 'openai-responses') {
    return DEFAULT_AGENT_PROTOCOL
  }
  if (normalized === 'openai-chat' || normalized === 'anthropic' || normalized === 'google') {
    return normalized
  }
  throw new Error(
    `不支持的 AI_PROTOCOL "${value?.trim()}"，可选值：openai-responses、openai-chat、anthropic、google。`,
  )
}

/** 解析单入口四行 AI 环境变量配置。 */
export function resolveAgentProviderConfig(
  environment: AgentEnvironment = process.env,
): AgentProviderConfig {
  const protocol = normalizeAgentProtocol(environment.AI_PROTOCOL)
  const apiKey = environment.AI_API_KEY?.trim() || undefined
  const baseURL = environment.AI_BASE_URL?.trim() || undefined
  const defaultModel = environment.AI_DEFAULT_MODEL?.trim() || DEFAULT_AGENT_MODELS[protocol]

  return {
    protocol,
    apiKey,
    baseURL,
    defaultModel,
  }
}

export function isAgentConfigured(environment: AgentEnvironment = process.env): boolean {
  return Boolean(resolveAgentProviderConfig(environment).apiKey)
}

export function resolveAgentProtocol(environment: AgentEnvironment = process.env): AgentProtocol {
  return resolveAgentProviderConfig(environment).protocol
}

export function resolveAgentModelName(environment: AgentEnvironment = process.env): string {
  return resolveAgentProviderConfig(environment).defaultModel
}

/** 根据消息协议、自定义端点、凭证与目标模型构造对应的 AI SDK LanguageModel。 */
export function resolveAgentLanguageModel(
  environment: AgentEnvironment = process.env,
  modelOverride?: string,
): LanguageModel {
  const { protocol, apiKey, baseURL, defaultModel } = resolveAgentProviderConfig(environment)
  if (!apiKey) {
    throw new Error('缺少 AI_API_KEY，请在 .env.local 配置后重试。')
  }
  const targetModel = modelOverride?.trim() || defaultModel

  switch (protocol) {
    case 'openai-responses':
      return createOpenAI({ apiKey, baseURL }).responses(targetModel)
    case 'openai-chat':
      return createOpenAI({ apiKey, baseURL }).chat(targetModel)
    case 'anthropic':
      return createAnthropic({ apiKey, baseURL })(targetModel)
    case 'google':
      return createGoogleGenerativeAI({ apiKey, baseURL })(targetModel)
  }
}

function resolveModelsEndpoint(protocol: AgentProtocol, baseURL?: string): string {
  const trimmed = (baseURL ?? DEFAULT_BASE_URLS[protocol]).replace(/\/+$/, '')
  if (protocol === 'anthropic' && trimmed === 'https://api.anthropic.com') {
    return 'https://api.anthropic.com/v1/models'
  }
  return `${trimmed}/models`
}

function buildModelsRequestHeaders(protocol: AgentProtocol, apiKey: string): Record<string, string> {
  if (protocol === 'anthropic') {
    return {
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    }
  }
  if (protocol === 'google') {
    return {
      'x-goog-api-key': apiKey,
    }
  }
  return {
    Authorization: `Bearer ${apiKey}`,
  }
}

function extractModelIds(protocol: AgentProtocol, payload: unknown): string[] {
  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, unknown>

  if (protocol === 'google' && Array.isArray(record.models)) {
    return record.models
      .map(item => (item && typeof item === 'object' ? (item as Record<string, unknown>).name : null))
      .filter((name): name is string => typeof name === 'string' && name.trim().length > 0)
      .map(name => name.replace(/^models\//, '').trim())
  }

  if (Array.isArray(record.data)) {
    return record.data
      .map(item => (item && typeof item === 'object' ? (item as Record<string, unknown>).id : null))
      .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      .map(id => id.trim())
  }

  return []
}

/** 按当前协议按需向上游 `/models` 拉取完整可用模型清单，失败时保留默认模型降级返回。 */
export async function fetchAvailableAgentModels(
  environment: AgentEnvironment = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<AgentModelsDiscovery> {
  const { protocol, apiKey, baseURL, defaultModel } = resolveAgentProviderConfig(environment)
  if (!apiKey) {
    return {
      protocol,
      defaultModel,
      models: [defaultModel],
      fetched: false,
      error: 'AI_API_KEY is not configured.',
    }
  }

  const endpoint = resolveModelsEndpoint(protocol, baseURL)
  try {
    const response = await fetchImpl(endpoint, {
      method: 'GET',
      headers: buildModelsRequestHeaders(protocol, apiKey),
      signal: AbortSignal.timeout(8_000),
      cache: 'no-store',
    })
    if (!response.ok) {
      return {
        protocol,
        defaultModel,
        models: [defaultModel],
        fetched: false,
        error: `Upstream /models returned HTTP ${response.status}.`,
      }
    }

    const payload = (await response.json()) as unknown
    const discovered = extractModelIds(protocol, payload)
    const unique = Array.from(new Set([defaultModel, ...discovered]))
    return {
      protocol,
      defaultModel,
      models: unique,
      fetched: true,
    }
  } catch (error) {
    return {
      protocol,
      defaultModel,
      models: [defaultModel],
      fetched: false,
      error: error instanceof Error ? error.message : 'Failed to reach upstream /models.',
    }
  }
}
