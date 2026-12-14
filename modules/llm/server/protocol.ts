import 'server-only'
import { createAnthropic } from '@ai-sdk/anthropic'
import { createGoogleGenerativeAI } from '@ai-sdk/google'
import { createOpenAI } from '@ai-sdk/openai'
import { generateText, type LanguageModel } from 'ai'
import { validateOutboundEndpointUrl } from '@/lib/server/outbound-url'
import type { LlmProtocol } from '../model'

const DEFAULT_BASE_URLS: Record<LlmProtocol, string> = {
  'openai-responses': 'https://api.openai.com/v1',
  'openai-chat': 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  google: 'https://generativelanguage.googleapis.com/v1beta',
}

export type UpstreamModelDiscovery = {
  ok: boolean
  models: string[]
  message: string
}

/** 按指定消息协议、自定义端点、密钥与目标模型构造对应的 AI SDK LanguageModel。 */
export function createProtocolLanguageModel(config: {
  protocol: LlmProtocol
  apiKey: string
  baseURL?: string | null
  modelId: string
}): LanguageModel {
  const apiKey = config.apiKey.trim()
  if (!apiKey) {
    throw new Error('供应商缺少 API Key，请先在设置页配置后再试。')
  }
  const baseURL = config.baseURL?.trim().replace(/\/+$/, '') || undefined
  const modelId = config.modelId.trim()

  switch (config.protocol) {
    case 'openai-responses':
      return createOpenAI({ apiKey, baseURL }).responses(modelId)
    case 'openai-chat':
      return createOpenAI({ apiKey, baseURL }).chat(modelId)
    case 'anthropic':
      return createAnthropic({ apiKey, baseURL })(modelId)
    case 'google':
      return createGoogleGenerativeAI({ apiKey, baseURL })(modelId)
  }
}

/**
 * 补齐跨厂商思考摘要回传所需的最小协议级选项：
 * - OpenAI Responses / Anthropic 收到 AI SDK 顶层 `reasoning` 时会自动下发思考摘要；
 * - Google Gemini 需显式携带 `thinkingConfig.includeThoughts = true` 才会输出思考文本。
 */
export function resolveProtocolReasoningProviderOptions(
  protocol: LlmProtocol,
  reasoning: 'none' | 'low' | 'medium' | 'high',
) {
  if (protocol === 'google' && reasoning !== 'none') {
    return {
      google: {
        thinkingConfig: {
          includeThoughts: true,
        },
      },
    }
  }
  return undefined
}

export function resolveModelsEndpoint(protocol: LlmProtocol, baseURL?: string | null): string {
  const trimmed = (baseURL?.trim() || DEFAULT_BASE_URLS[protocol]).replace(/\/+$/, '')
  if (trimmed.endsWith('/models')) {
    return trimmed
  }
  if (protocol === 'anthropic' && trimmed === 'https://api.anthropic.com') {
    return 'https://api.anthropic.com/v1/models'
  }
  return `${trimmed}/models`
}

function buildModelsRequestHeaders(protocol: LlmProtocol, apiKey: string): Record<string, string> {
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

function extractIdsFromArray(items: unknown[], normalizeName?: (value: string) => string): string[] {
  const collected: string[] = []
  for (const item of items) {
    if (typeof item === 'string' && item.trim()) {
      collected.push(normalizeName ? normalizeName(item.trim()) : item.trim())
      continue
    }
    if (!item || typeof item !== 'object') continue
    const record = item as Record<string, unknown>
    const raw =
      typeof record.id === 'string' && record.id.trim()
        ? record.id.trim()
        : typeof record.name === 'string' && record.name.trim()
          ? record.name.trim()
          : null
    if (raw) {
      collected.push(normalizeName ? normalizeName(raw) : raw)
    }
  }
  return Array.from(new Set(collected))
}

export function extractModelIds(protocol: LlmProtocol, payload: unknown): string[] {
  if (Array.isArray(payload)) {
    return extractIdsFromArray(
      payload,
      protocol === 'google' ? name => name.replace(/^models\//, '') : undefined,
    )
  }
  if (!payload || typeof payload !== 'object') return []
  const record = payload as Record<string, unknown>

  if (Array.isArray(record.models)) {
    return extractIdsFromArray(
      record.models,
      protocol === 'google' ? name => name.replace(/^models\//, '') : undefined,
    )
  }

  if (Array.isArray(record.data)) {
    return extractIdsFromArray(record.data)
  }

  return []
}

/** 向上游 `/models` 端点拉取可用模型清单，用于后台供应商测试与模型导入。 */
export async function fetchUpstreamModels(
  config: {
    protocol: LlmProtocol
    apiKey: string
    baseURL?: string | null
  },
  fetchImpl: typeof fetch = fetch,
): Promise<UpstreamModelDiscovery> {
  const apiKey = config.apiKey.trim()
  if (!apiKey) {
    return { ok: false, models: [], message: '请先填写 API Key。' }
  }

  const endpoint = resolveModelsEndpoint(config.protocol, config.baseURL)
  const checkedUrl = validateOutboundEndpointUrl(endpoint)
  if (!checkedUrl.ok) {
    return { ok: false, models: [], message: checkedUrl.message }
  }

  try {
    const response = await fetchImpl(checkedUrl.url.toString(), {
      method: 'GET',
      headers: buildModelsRequestHeaders(config.protocol, apiKey),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    })
    if (!response.ok) {
      return {
        ok: false,
        models: [],
        message: `Upstream /models returned HTTP ${response.status}.`,
      }
    }

    const payload = (await response.json()) as unknown
    const models = extractModelIds(config.protocol, payload)
    return {
      ok: true,
      models,
      message: models.length > 0
        ? `Connected (${models.length} models found).`
        : 'Connected, no models returned.',
    }
  } catch (error) {
    return {
      ok: false,
      models: [],
      message: error instanceof Error ? `Connection failed: ${error.message}` : 'Connection failed.',
    }
  }
}

export type ModelConnectionTestResult = {
  ok: boolean
  message: string
}

/** 针对单个已选定模型发起最小真实对话探活，验证协议、端点与密钥是否可用。 */
export async function testLlmModelConnection(
  config: {
    protocol: LlmProtocol
    apiKey: string
    baseURL?: string | null
    modelId: string
  },
  generateTextImpl: typeof generateText = generateText,
): Promise<ModelConnectionTestResult> {
  const apiKey = config.apiKey.trim()
  if (!apiKey) {
    return { ok: false, message: '供应商缺少 API Key，无法测试模型。' }
  }
  const baseURL = config.baseURL?.trim()
  if (baseURL) {
    const checked = validateOutboundEndpointUrl(baseURL)
    if (!checked.ok) {
      return { ok: false, message: checked.message }
    }
  }

  try {
    const model = createProtocolLanguageModel(config)
    const response = await generateTextImpl({
      model,
      prompt: 'Reply with ok.',
      maxOutputTokens: 16,
      abortSignal: AbortSignal.timeout(15_000),
    })
    const preview = response.text.trim().slice(0, 60)
    return {
      ok: true,
      message: preview ? `Model ${config.modelId} responded: "${preview}"` : `Model ${config.modelId} responded successfully.`,
    }
  } catch (error) {
    return {
      ok: false,
      message: error instanceof Error ? `Model test failed: ${error.message}` : 'Model test failed.',
    }
  }
}
