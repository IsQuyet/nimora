// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import {
  fetchAvailableAgentModels,
  isAgentConfigured,
  normalizeAgentProtocol,
  resolveAgentLanguageModel,
  resolveAgentModelName,
  resolveAgentProtocol,
  resolveAgentProviderConfig,
} from './provider'

describe('AI 单入口多协议与 /models 解析', () => {
  it('默认回退为 openai-responses 与各协议默认模型，不再读取旧 OPENAI_* 变量', () => {
    const legacyOnly = {
      OPENAI_API_KEY: 'sk-old-ignored',
      OPENAI_MODEL: 'gpt-4o-mini',
    }
    expect(isAgentConfigured(legacyOnly)).toBe(false)

    const env = {
      AI_API_KEY: 'sk-unified',
      AI_BASE_URL: 'https://newapi.example/v1',
      AI_DEFAULT_MODEL: 'gpt-4o-mini',
    }
    expect(resolveAgentProviderConfig(env)).toEqual({
      protocol: 'openai-responses',
      apiKey: 'sk-unified',
      baseURL: 'https://newapi.example/v1',
      defaultModel: 'gpt-4o-mini',
    })
    expect(isAgentConfigured(env)).toBe(true)
    expect(resolveAgentProtocol(env)).toBe('openai-responses')
    expect(resolveAgentModelName(env)).toBe('gpt-4o-mini')
    expect(resolveAgentProviderConfig({ AI_PROTOCOL: 'anthropic', AI_API_KEY: 'sk-ant' }).defaultModel).toBe(
      'claude-sonnet-4-5',
    )
    expect(resolveAgentProviderConfig({ AI_PROTOCOL: 'google', AI_API_KEY: 'g-key' }).defaultModel).toBe(
      'gemini-2.5-flash',
    )
    expect(normalizeAgentProtocol('openai')).toBe('openai-responses')
  })

  it('能为四种受支持协议与运行时覆盖模型创建对应的 LanguageModel 实例', () => {
    const responsesModel = resolveAgentLanguageModel({
      AI_PROTOCOL: 'openai-responses',
      AI_API_KEY: 'k1',
      AI_DEFAULT_MODEL: 'gpt-4.1-mini',
    })
    const chatModel = resolveAgentLanguageModel(
      {
        AI_PROTOCOL: 'openai-chat',
        AI_API_KEY: 'k2',
        AI_BASE_URL: 'https://newapi.example/v1',
        AI_DEFAULT_MODEL: 'deepseek-chat',
      },
      'qwen-max',
    )
    const anthropicModel = resolveAgentLanguageModel({
      AI_PROTOCOL: 'anthropic',
      AI_API_KEY: 'k3',
    })
    const googleModel = resolveAgentLanguageModel({
      AI_PROTOCOL: 'google',
      AI_API_KEY: 'k4',
    })

    if (typeof responsesModel !== 'string') {
      expect(responsesModel.provider).toBe('openai.responses')
      expect(responsesModel.modelId).toBe('gpt-4.1-mini')
    }
    if (typeof chatModel !== 'string') {
      expect(chatModel.provider).toBe('openai.chat')
      expect(chatModel.modelId).toBe('qwen-max')
    }
    if (typeof anthropicModel !== 'string') {
      expect(anthropicModel.provider).toBe('anthropic.messages')
      expect(anthropicModel.modelId).toBe('claude-sonnet-4-5')
    }
    if (typeof googleModel !== 'string') {
      expect(googleModel.provider).toBe('google.generative-ai')
      expect(googleModel.modelId).toBe('gemini-2.5-flash')
    }
  })

  it('能按协议请求上游 /models 列表，并在上游不支持时保留默认模型降级返回', async () => {
    const openaiFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: [{ id: 'deepseek-chat' }, { id: 'claude-sonnet-4-5' }, { id: 'deepseek-chat' }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )

    const openaiResult = await fetchAvailableAgentModels(
      {
        AI_PROTOCOL: 'openai-chat',
        AI_BASE_URL: 'https://newapi.example/v1/',
        AI_API_KEY: 'sk-newapi',
        AI_DEFAULT_MODEL: 'gpt-4.1-mini',
      },
      openaiFetch as unknown as typeof fetch,
    )
    expect(openaiFetch).toHaveBeenCalledWith(
      'https://newapi.example/v1/models',
      expect.objectContaining({
        headers: { Authorization: 'Bearer sk-newapi' },
      }),
    )
    expect(openaiResult).toEqual({
      protocol: 'openai-chat',
      defaultModel: 'gpt-4.1-mini',
      models: ['gpt-4.1-mini', 'deepseek-chat', 'claude-sonnet-4-5'],
      fetched: true,
    })

    const googleFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          models: [{ name: 'models/gemini-2.5-pro' }, { name: 'models/gemini-2.5-flash' }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )
    const googleResult = await fetchAvailableAgentModels(
      {
        AI_PROTOCOL: 'google',
        AI_API_KEY: 'g-key',
      },
      googleFetch as unknown as typeof fetch,
    )
    expect(googleFetch).toHaveBeenCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models',
      expect.objectContaining({
        headers: { 'x-goog-api-key': 'g-key' },
      }),
    )
    expect(googleResult.models).toEqual(['gemini-2.5-flash', 'gemini-2.5-pro'])

    const fallbackResult = await fetchAvailableAgentModels(
      {
        AI_PROTOCOL: 'anthropic',
        AI_BASE_URL: 'https://api.anthropic.com',
        AI_API_KEY: 'ant-key',
      },
      (async () => new Response('Not Found', { status: 404 })) as unknown as typeof fetch,
    )
    expect(fallbackResult).toEqual({
      protocol: 'anthropic',
      defaultModel: 'claude-sonnet-4-5',
      models: ['claude-sonnet-4-5'],
      fetched: false,
      error: 'Upstream /models returned HTTP 404.',
    })
  })

  it('缺少 AI_API_KEY 或协议不受支持时明确报错', () => {
    expect(() => resolveAgentLanguageModel({})).toThrow(/AI_API_KEY/)
    expect(() => normalizeAgentProtocol('unknown-proto')).toThrow(/AI_PROTOCOL/)
  })
})
