// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  closeDatabaseConnections,
  type ManagedDatabase,
} from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import {
  importLlmModelsForProvider,
  listEnabledModelOptions,
  listModelConfigs,
  resolveConfiguredModelTarget,
  saveLlmModel,
  saveLlmProvider,
  setDefaultLlmModel,
  testRegisteredLlmModel,
} from './credentials-llm'
import {
  createProtocolLanguageModel,
  fetchUpstreamModels,
  resolveProtocolReasoningProviderOptions,
} from './protocol'

let shared: SharedTestDatabase
let database: ManagedDatabase
const masterSecret = 'llm-provider-test-master-secret'

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  database = await shared.open()
})

afterEach(async () => {
  await database?.close()
  await closeDatabaseConnections()
})

afterAll(async () => {
  await shared?.close()
})

describe('AI 多协议适配器、上游 /models 拉取与数据库配置', () => {
  it('能为四种受支持协议创建对应的 LanguageModel 实例并向 /models 拉取清单', async () => {
    const responsesModel = createProtocolLanguageModel({
      protocol: 'openai-responses',
      apiKey: 'k1',
      modelId: 'gpt-4.1-mini',
    })
    const chatModel = createProtocolLanguageModel({
      protocol: 'openai-chat',
      apiKey: 'k2',
      baseURL: 'https://openrouter.ai/api/v1/',
      modelId: 'deepseek-chat',
    })
    const anthropicModel = createProtocolLanguageModel({
      protocol: 'anthropic',
      apiKey: 'k3',
      modelId: 'claude-sonnet-4-5',
    })
    const googleModel = createProtocolLanguageModel({
      protocol: 'google',
      apiKey: 'k4',
      modelId: 'gemini-2.5-flash',
    })

    if (typeof responsesModel !== 'string') expect(responsesModel.provider).toBe('openai.responses')
    if (typeof chatModel !== 'string') expect(chatModel.provider).toBe('openai.chat')
    if (typeof anthropicModel !== 'string') expect(anthropicModel.provider).toBe('anthropic.messages')
    if (typeof googleModel !== 'string') expect(googleModel.provider).toBe('google.generative-ai')

    const mockFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          data: [{ id: 'gpt-4o' }, { id: 'deepseek-chat' }, { id: 'gpt-4o' }],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    )
    const discovered = await fetchUpstreamModels(
      { protocol: 'openai-chat', baseURL: 'https://custom-gateway.test/v1/', apiKey: 'sk-test' },
      mockFetch as unknown as typeof fetch,
    )
    expect(discovered.ok).toBe(true)
    expect(discovered.models).toEqual(['gpt-4o', 'deepseek-chat'])
    expect(mockFetch).toHaveBeenCalledWith('https://custom-gateway.test/v1/models', expect.any(Object))
  })

  it('将供应商密钥加密存库、支持推理选项与单默认模型约束及单模型连通探活', async () => {
    const provider = await saveLlmProvider(
      database,
      {
        name: 'Custom OpenAI Compatible',
        protocol: 'openai-responses',
        baseUrl: 'https://custom-gateway.test/v1',
        apiKey: 'sk-real-secret-9999',
        enabled: true,
      },
      { masterSecret },
    )

    expect(provider.hasApiKey).toBe(true)
    expect(provider.apiKeyMask).toBe('sk-••••9999')
    expect(JSON.stringify(provider)).not.toContain('sk-real-secret-9999')

    await importLlmModelsForProvider(database, provider.id, ['gpt-4.1-mini', 'o3-mini'])
    const modelsBefore = await listModelConfigs(database)
    const reasoningModel = modelsBefore.find(item => item.modelId === 'o3-mini')
    expect(reasoningModel).toBeDefined()

    // 更新标签并设为默认模型
    await saveLlmModel(database, {
      id: reasoningModel!.id,
      providerId: provider.id,
      modelId: 'o3-mini',
      label: 'o3-mini',
      isDefault: true,
      enabled: true,
      sortOrder: 0,
    })

    const resolvedTarget = await resolveConfiguredModelTarget(database, 'o3-mini', { masterSecret })
    expect(resolvedTarget?.modelId).toBe('o3-mini')
    expect(resolvedTarget?.protocol).toBe('openai-responses')

    const resolvedMini = await resolveConfiguredModelTarget(database, 'gpt-4.1-mini', { masterSecret })
    expect(resolvedMini?.modelId).toBe('gpt-4.1-mini')

    const enabledOptions = await listEnabledModelOptions(database)
    expect(enabledOptions[0]?.modelId).toBe('o3-mini')
    expect(enabledOptions[0]?.isDefault).toBe(true)

    await setDefaultLlmModel(database, modelsBefore[0].id)
    const updatedOptions = await listEnabledModelOptions(database)
    expect(updatedOptions.find(item => item.isDefault)?.modelId).toBe(modelsBefore[0].modelId)

    const fakeGenerateText = vi.fn(async () => ({ text: 'ok' }))
    const tested = await testRegisteredLlmModel(database, reasoningModel!.id, {
      masterSecret,
      generateTextImpl: fakeGenerateText as unknown as NonNullable<Parameters<typeof testRegisteredLlmModel>[2]>['generateTextImpl'],
    })
    expect(tested.ok).toBe(true)
    expect(tested.message).toContain('o3-mini')
    expect(fakeGenerateText).toHaveBeenCalledTimes(1)
  })

  it('仅对 Google 协议且非 none 思考档位补齐 includeThoughts 摘要选项', () => {
    expect(resolveProtocolReasoningProviderOptions('google', 'medium')).toEqual({
      google: { thinkingConfig: { includeThoughts: true } },
    })
    expect(resolveProtocolReasoningProviderOptions('google', 'none')).toBeUndefined()
    expect(resolveProtocolReasoningProviderOptions('openai-responses', 'high')).toBeUndefined()
    expect(resolveProtocolReasoningProviderOptions('anthropic', 'low')).toBeUndefined()
  })
})
