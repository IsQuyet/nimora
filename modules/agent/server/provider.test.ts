// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  isAgentConfigured,
  normalizeAgentProtocol,
  resolveAgentLanguageModel,
  resolveAgentModelName,
  resolveAgentProtocol,
  resolveAgentProviderConfig,
} from './provider'

describe('AI 多协议适配器解析', () => {
  it('默认回退为 openai-responses，并兼容旧 OPENAI_* 环境变量', () => {
    const env = {
      OPENAI_API_KEY: 'sk-legacy-key',
      OPENAI_BASE_URL: 'https://legacy-proxy.example/v1',
      OPENAI_MODEL: 'gpt-4o-mini',
    }

    expect(resolveAgentProviderConfig(env)).toEqual({
      protocol: 'openai-responses',
      apiKey: 'sk-legacy-key',
      baseURL: 'https://legacy-proxy.example/v1',
      modelName: 'gpt-4o-mini',
    })
    expect(isAgentConfigured(env)).toBe(true)
    expect(resolveAgentProtocol(env)).toBe('openai-responses')
    expect(resolveAgentModelName(env)).toBe('gpt-4o-mini')
  })

  it('AI_* 环境变量优先级高于 OPENAI_*，且各协议拥有合理默认模型', () => {
    const env = {
      AI_PROTOCOL: 'anthropic',
      AI_API_KEY: 'sk-ant-new',
      AI_BASE_URL: 'https://claude-relay.example/v1',
      OPENAI_API_KEY: 'sk-old-key',
      OPENAI_BASE_URL: 'https://old.example/v1',
    }

    expect(resolveAgentProviderConfig(env)).toEqual({
      protocol: 'anthropic',
      apiKey: 'sk-ant-new',
      baseURL: 'https://claude-relay.example/v1',
      modelName: 'claude-sonnet-4-5',
    })
    expect(resolveAgentProviderConfig({ AI_PROTOCOL: 'google', AI_API_KEY: 'g-key' }).modelName).toBe(
      'gemini-2.5-flash',
    )
    expect(normalizeAgentProtocol('openai')).toBe('openai-responses')
  })

  it('能为四种受支持协议创建对应的 LanguageModel 实例', () => {
    const responsesModel = resolveAgentLanguageModel({
      AI_PROTOCOL: 'openai-responses',
      AI_API_KEY: 'k1',
      AI_MODEL: 'gpt-4.1-mini',
    })
    const chatModel = resolveAgentLanguageModel({
      AI_PROTOCOL: 'openai-chat',
      AI_API_KEY: 'k2',
      AI_BASE_URL: 'https://api.deepseek.com/v1',
      AI_MODEL: 'deepseek-chat',
    })
    const anthropicModel = resolveAgentLanguageModel({
      AI_PROTOCOL: 'anthropic',
      AI_API_KEY: 'k3',
      AI_MODEL: 'claude-sonnet-4-5',
    })
    const googleModel = resolveAgentLanguageModel({
      AI_PROTOCOL: 'google',
      AI_API_KEY: 'k4',
      AI_MODEL: 'gemini-2.5-flash',
    })

    expect(typeof responsesModel).toBe('object')
    expect(typeof chatModel).toBe('object')
    expect(typeof anthropicModel).toBe('object')
    expect(typeof googleModel).toBe('object')
    if (typeof responsesModel !== 'string') expect(responsesModel.provider).toBe('openai.responses')
    if (typeof chatModel !== 'string') expect(chatModel.provider).toBe('openai.chat')
    if (typeof anthropicModel !== 'string') expect(anthropicModel.provider).toBe('anthropic.messages')
    if (typeof googleModel !== 'string') expect(googleModel.provider).toBe('google.generative-ai')
  })

  it('缺少 API Key 或协议不受支持时明确报错', () => {
    expect(() => resolveAgentLanguageModel({})).toThrow(/AI_API_KEY/)
    expect(() => normalizeAgentProtocol('unknown-proto')).toThrow(/AI_PROTOCOL/)
  })
})
