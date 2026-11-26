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
  modelName: string
}

/** 将环境变量里的协议名归一化为受支持的四类消息格式，保留 openai 作为 openai-responses 的兼容别名。 */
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

/** 解析统一协议环境变量（AI_* 优先，兼容旧 OPENAI_* 环境变量）。 */
export function resolveAgentProviderConfig(
  environment: AgentEnvironment = process.env,
): AgentProviderConfig {
  const protocol = normalizeAgentProtocol(environment.AI_PROTOCOL)
  const apiKey = environment.AI_API_KEY?.trim() || environment.OPENAI_API_KEY?.trim() || undefined
  const baseURL = environment.AI_BASE_URL?.trim() || environment.OPENAI_BASE_URL?.trim() || undefined
  const modelName =
    environment.AI_MODEL?.trim() ||
    environment.OPENAI_MODEL?.trim() ||
    DEFAULT_AGENT_MODELS[protocol]

  return {
    protocol,
    apiKey,
    baseURL,
    modelName,
  }
}

export function isAgentConfigured(environment: AgentEnvironment = process.env): boolean {
  return Boolean(resolveAgentProviderConfig(environment).apiKey)
}

export function resolveAgentProtocol(environment: AgentEnvironment = process.env): AgentProtocol {
  return resolveAgentProviderConfig(environment).protocol
}

export function resolveAgentModelName(environment: AgentEnvironment = process.env): string {
  return resolveAgentProviderConfig(environment).modelName
}

/** 根据消息协议、自定义端点和凭证构造对应的 AI SDK LanguageModel。 */
export function resolveAgentLanguageModel(
  environment: AgentEnvironment = process.env,
): LanguageModel {
  const { protocol, apiKey, baseURL, modelName } = resolveAgentProviderConfig(environment)
  if (!apiKey) {
    throw new Error('缺少 AI_API_KEY（或兼容变量 OPENAI_API_KEY），请在 .env.local 配置后重试。')
  }

  switch (protocol) {
    case 'openai-responses':
      return createOpenAI({ apiKey, baseURL }).responses(modelName)
    case 'openai-chat':
      return createOpenAI({ apiKey, baseURL }).chat(modelName)
    case 'anthropic':
      return createAnthropic({ apiKey, baseURL })(modelName)
    case 'google':
      return createGoogleGenerativeAI({ apiKey, baseURL })(modelName)
  }
}
