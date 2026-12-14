// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { simulateReadableStream, ToolLoopAgent } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { closeDatabaseConnections, openDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createAgentConversationStore } from '@/modules/agent/server/conversation-store'
import * as agentModule from '@/modules/agent/server/agent'
import {
  importLlmModelsForProvider,
  saveLlmProvider,
} from '@/modules/llm/server/credentials-llm'
import { getAdminSession } from '@/modules/auth/server/auth'
import { createTestAdminSession } from '@/test/admin-session'
import { GET as listConversations, POST as createConversation } from './conversations/route'
import { DELETE as deleteConversation, GET as getConversation } from './conversations/[id]/route'
import { GET as listModels } from './models/route'
import { POST } from './route'

vi.mock('next/server', async importOriginal => ({
  ...(await importOriginal<typeof import('next/server')>()),
  connection: vi.fn(async () => {}),
}))
vi.mock('@/modules/auth/server/auth', () => ({ getAdminSession: vi.fn() }))

let shared: SharedTestDatabase
let filename: string
const origin = 'http://localhost:3000'
const masterSecret = 'agent-route-test-auth-secret'

beforeAll(async () => {
  shared = await startSharedTestDatabase()
  filename = shared.url
})

async function seedConfiguredModel() {
  const db = await openDatabase(filename)
  try {
    const provider = await saveLlmProvider(
      db,
      {
        name: 'Test OpenAI',
        protocol: 'openai-responses',
        baseUrl: '',
        apiKey: 'sk-test-placeholder',
        enabled: true,
      },
      { masterSecret },
    )
    await importLlmModelsForProvider(db, provider.id, ['gpt-4.1-mini', 'o3-mini'])
  } finally {
    await db.close()
  }
}

beforeEach(async () => {
  await shared.reset()
  vi.stubEnv('DATABASE_URL', filename)
  vi.stubEnv('SITE_URL', origin)
  vi.stubEnv('AUTH_SECRET', masterSecret)
  vi.mocked(getAdminSession).mockReset().mockResolvedValue(createTestAdminSession())
})

afterEach(async () => {
  await closeDatabaseConnections()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

afterAll(async () => {
  await shared?.close()
})

function makeRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`${origin}/api/admin/agent`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin,
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  })
}

const samplePayload = {
  messages: [
    {
      id: 'msg-1',
      role: 'user',
      parts: [{ type: 'text', text: '帮我规划博客结构' }],
    },
  ],
}

describe('管理员 Agent Route Handler 与会话接口', () => {
  it('校验来源、数据库配置就绪状态、管理员鉴权与请求体', async () => {
    const missingOrigin = new Request(`${origin}/api/admin/agent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(samplePayload),
    })
    expect((await POST(missingOrigin)).status).toBe(403)
    expect((await POST(makeRequest(samplePayload, { origin: 'https://evil.example' }))).status).toBe(403)

    // 尚未配置供应商与模型时返回 503
    expect((await POST(makeRequest(samplePayload))).status).toBe(503)

    vi.mocked(getAdminSession).mockResolvedValueOnce(null)
    expect((await POST(makeRequest(samplePayload))).status).toBe(401)

    expect((await POST(makeRequest('{invalid-json'))).status).toBe(400)
    expect((await POST(makeRequest({ messages: [] }))).status).toBe(400)
    expect((await POST(makeRequest({ ...samplePayload, reasoning: 'ultra' }))).status).toBe(400)
    // 拒绝外链附件 URL（仅允许 inline data URL，阻断 SSRF）
    expect(
      (
        await POST(
          makeRequest({
            messages: [
              {
                id: 'msg-ssrf',
                role: 'user',
                parts: [{ type: 'file', mediaType: 'image/png', url: 'http://169.254.169.254/latest/meta-data/' }],
              },
            ],
          }),
        )
      ).status,
    ).toBe(400)
  })

  it('管理员鉴权通过且已配置模型后返回流式 UIMessage 响应并持久化会话与轨迹', async () => {
    await seedConfiguredModel()
    const conversationId = randomUUID()
    const mockModel = new MockLanguageModelV4({
      doStream: async () => ({
        stream: simulateReadableStream({
          chunks: [
            { type: 'text-start', id: 'text-1' },
            { type: 'text-delta', id: 'text-1', delta: 'Hello from Nimora Agent.' },
            { type: 'text-end', id: 'text-1' },
            {
              type: 'finish',
              finishReason: { unified: 'stop', raw: undefined },
              logprobs: undefined,
              usage: {
                inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
                outputTokens: { total: 6, text: 6, reasoning: undefined },
              },
            },
          ],
        }),
      }),
    })

    vi.spyOn(agentModule, 'createAdminWritingAgent').mockImplementation(({ onStepCompleted, onRunCompleted }) =>
      new ToolLoopAgent({
        model: mockModel,
        async onStepFinish({ stepNumber, usage }) {
          await onStepCompleted?.({
            stepNumber: stepNumber ?? 1,
            inputTokens: usage.inputTokens ?? 0,
            outputTokens: usage.outputTokens ?? 0,
          })
        },
        async onEnd({ steps, usage, stoppedBy }) {
          await onRunCompleted?.({
            stepCount: steps.length,
            inputTokens: usage.inputTokens ?? 0,
            outputTokens: usage.outputTokens ?? 0,
            stoppedBy: stoppedBy ?? 'model',
          })
        },
      }) as unknown as ReturnType<typeof agentModule.createAdminWritingAgent>,
    )

    const response = await POST(
      makeRequest({ conversationId, reasoning: 'high', ...samplePayload }),
    )
    expect(response.status).toBe(200)
    expect(agentModule.createAdminWritingAgent).toHaveBeenCalledWith(
      expect.objectContaining({
        reasoning: 'high',
      }),
    )
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    expect(response.headers.get('x-agent-conversation-id')).toBe(conversationId)

    const text = await response.text()
    expect(text).toContain('Hello from Nimora Agent.')

    await closeDatabaseConnections()
    const db = await openDatabase(filename)
    try {
      const saved = await createAgentConversationStore(db).getConversation(conversationId)
      expect(saved).not.toBeNull()
      expect(saved?.conversation.title).toBe('帮我规划博客结构')
      expect(saved?.messages).toHaveLength(2)
      expect(saved?.runs).toHaveLength(1)
      expect(saved?.runs[0]).toMatchObject({ stepCount: 1, inputTokens: 10, outputTokens: 6 })
    } finally {
      await db.close()
    }
  })

  it('支持后台会话 CRUD 及已启用模型列表接口并校验权限', async () => {
    await seedConfiguredModel()

    vi.mocked(getAdminSession).mockResolvedValueOnce(null)
    expect((await listConversations(new Request(`${origin}/api/admin/agent/conversations`))).status).toBe(401)

    const createdRes = await createConversation(
      new Request(`${origin}/api/admin/agent/conversations`, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify({ title: 'Architecture session' }),
      }),
    )
    expect(createdRes.status).toBe(201)
    const { conversation } = await createdRes.json()

    const listRes = await listConversations(new Request(`${origin}/api/admin/agent/conversations`))
    expect(listRes.status).toBe(200)
    expect((await listRes.json()).conversations).toHaveLength(1)

    const getRes = await getConversation(
      new Request(`${origin}/api/admin/agent/conversations/${conversation.id}`),
      { params: Promise.resolve({ id: conversation.id }) },
    )
    expect(getRes.status).toBe(200)
    expect((await getRes.json()).conversation.title).toBe('Architecture session')

    const delRes = await deleteConversation(
      new Request(`${origin}/api/admin/agent/conversations/${conversation.id}`, {
        method: 'DELETE',
        headers: { origin },
      }),
      { params: Promise.resolve({ id: conversation.id }) },
    )
    expect(delRes.status).toBe(200)
    expect((await delRes.json()).deleted).toBe(true)

    const modelsRes = await listModels()
    expect(modelsRes.status).toBe(200)
    const modelsJson = await modelsRes.json()
    expect(modelsJson.configured).toBe(true)
    expect(modelsJson.models.map((item: { modelId: string }) => item.modelId)).toEqual([
      'gpt-4.1-mini',
      'o3-mini',
    ])

    vi.mocked(getAdminSession).mockResolvedValueOnce(null)
    expect((await listModels()).status).toBe(401)
  })
})
