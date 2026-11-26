// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { simulateReadableStream, ToolLoopAgent } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDatabaseConnections, initializeDatabase } from '@/lib/server/database'
import { getAdminSession } from '@/modules/auth/server/auth'
import { createTestAdminSession } from '@/test/admin-session'
import * as agentModule from '@/modules/agent/server/agent'
import { POST } from './route'

vi.mock('next/server', () => ({ connection: vi.fn(async () => {}) }))
vi.mock('@/modules/auth/server/auth', () => ({ getAdminSession: vi.fn() }))

let directory: string
let filename: string
const origin = 'http://localhost:3000'

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-agent-route-'))
  filename = join(directory, 'pgdata')
  vi.stubEnv('DATABASE_PATH', filename)
  vi.stubEnv('SITE_URL', origin)
  vi.stubEnv('OPENAI_API_KEY', 'sk-test-placeholder')
  vi.mocked(getAdminSession).mockReset().mockResolvedValue(createTestAdminSession())
  await initializeDatabase(filename)
})

afterEach(async () => {
  await closeDatabaseConnections()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  if (directory) rmSync(directory, { recursive: true, force: true })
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
      parts: [{ type: 'text', text: 'Hi' }],
    },
  ],
}

describe('管理员 Agent Route Handler', () => {
  it('校验来源、环境配置、管理员鉴权与请求体', async () => {
    const missingOrigin = new Request(`${origin}/api/admin/agent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(samplePayload),
    })
    expect((await POST(missingOrigin)).status).toBe(403)
    expect((await POST(makeRequest(samplePayload, { origin: 'https://evil.example' }))).status).toBe(403)

    vi.stubEnv('OPENAI_API_KEY', '')
    expect((await POST(makeRequest(samplePayload))).status).toBe(503)
    vi.stubEnv('OPENAI_API_KEY', 'sk-test-placeholder')

    vi.mocked(getAdminSession).mockResolvedValueOnce(null)
    expect((await POST(makeRequest(samplePayload))).status).toBe(401)

    expect((await POST(makeRequest('{invalid-json'))).status).toBe(400)
    expect((await POST(makeRequest({ messages: [] }))).status).toBe(400)
  })

  it('管理员鉴权通过后返回流式 UIMessage 响应', async () => {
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
                inputTokens: {
                  total: 10,
                  noCache: 10,
                  cacheRead: undefined,
                  cacheWrite: undefined,
                },
                outputTokens: {
                  total: 6,
                  text: 6,
                  reasoning: undefined,
                },
              },
            },
          ],
        }),
      }),
    })

    vi.spyOn(agentModule, 'createAdminWritingAgent').mockImplementation(
      () => new ToolLoopAgent({ model: mockModel }) as unknown as ReturnType<typeof agentModule.createAdminWritingAgent>,
    )

    const response = await POST(makeRequest(samplePayload))
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    const text = await response.text()
    expect(text).toContain('Hello from Nimora Agent.')
  })
})
