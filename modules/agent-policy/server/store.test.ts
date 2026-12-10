// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabaseConnections, type ManagedDatabase } from '@/lib/server/database'
import { listTopPublicIps } from '@/modules/agent/server/usage-store'
import { blockIp, isIpBlocked, listBlockedIps, unblockIp } from '@/modules/auth/server/ip-controls'
import { saveLlmModel, saveLlmProvider } from '@/modules/llm/server/credentials-llm'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import {
  checkAndRecordPublicRequest,
  getAgentPublicPolicy,
  getAgentWritingMemory,
  getPublicAgentQuotaStatus,
  recordIncrementalPublicTokens,
  resetTodayPublicUsage,
  saveAgentPublicPolicy,
  saveAgentWritingMemory,
} from './store'

let shared: SharedTestDatabase
let db: ManagedDatabase
const masterSecret = 'agent-policy-circuit-breaker-secret'

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  db = await shared.open()
})

afterEach(async () => {
  await db?.close()
  await closeDatabaseConnections()
})

afterAll(async () => {
  await shared?.close()
})

async function seedPublicModel() {
  const provider = await saveLlmProvider(
    db,
    {
      name: 'Public OpenAI',
      protocol: 'openai-responses',
      baseUrl: '',
      apiKey: 'sk-public-test',
      enabled: true,
    },
    { masterSecret },
  )
  return saveLlmModel(db, {
    providerId: provider.id,
    modelId: 'gpt-4.1-mini',
    label: 'GPT-4.1 Mini',
    isReasoning: false,
    isDefault: true,
    enabled: true,
    publicEnabled: true,
    sortOrder: 0,
  })
}

describe('公开 AI 断路器与独立写作记忆（agent-policy）', () => {
  it('默认关闭公开对话；无可用公开模型时禁止开启，有公开模型后可持久化保存策略', async () => {
    const initial = await getAgentPublicPolicy(db)
    expect(initial.publicChatEnabled).toBe(false)
    expect(initial.dailyRequestLimit).toBe(500)
    expect(initial.dailyTokenLimit).toBe(500_000)
    expect(initial.trippedAt).toBeNull()

    await expect(
      saveAgentPublicPolicy(db, {
        publicChatEnabled: true,
        dailyRequestLimit: 100,
        dailyTokenLimit: 50_000,
        maxStepsPerRun: 6,
      }),
    ).rejects.toThrow(/公开模型池暂无已启用模型/)

    await seedPublicModel()
    const saved = await saveAgentPublicPolicy(db, {
      publicChatEnabled: true,
      dailyRequestLimit: 100,
      dailyTokenLimit: 50_000,
      maxStepsPerRun: 6,
    })
    expect(saved.publicChatEnabled).toBe(true)
    expect(saved.dailyRequestLimit).toBe(100)
    expect(saved.dailyTokenLimit).toBe(50_000)
    expect(saved.maxStepsPerRun).toBe(6)
    expect(saved.trippedAt).toBeNull()
  })

  it('免门禁允许同 IP 连续并发请求，全站每日请求数超阈值时自动跳闸关停并支持重置合闸', async () => {
    await seedPublicModel()
    const t0 = new Date('2026-12-01T10:00:00.000Z')

    const disabled = await checkAndRecordPublicRequest(db, '203.0.113.10', t0)
    expect(disabled).toMatchObject({ ok: false, reason: 'disabled', status: 503 })

    await saveAgentPublicPolicy(db, {
      publicChatEnabled: true,
      dailyRequestLimit: 2,
      dailyTokenLimit: 10_000,
      maxStepsPerRun: 8,
    })

    const r1 = await checkAndRecordPublicRequest(db, '203.0.113.10', t0)
    const r2 = await checkAndRecordPublicRequest(db, '203.0.113.10', t0)
    expect(r1.ok).toBe(true)
    expect(r2.ok).toBe(true)

    const r3 = await checkAndRecordPublicRequest(db, '198.51.100.20', t0)
    expect(r3).toMatchObject({ ok: false, reason: 'circuit_tripped', status: 503 })

    const status = await getPublicAgentQuotaStatus(db, { now: t0 })
    expect(status.enabled).toBe(false)
    expect(status.tripped).toBe(true)
    expect(status.trippedAt).toBe(t0.toISOString())
    expect(status.trippedReason).toContain('2 次')

    const afterTrip = await checkAndRecordPublicRequest(db, '198.51.100.20', t0)
    expect(afterTrip).toMatchObject({ ok: false, reason: 'disabled', status: 503 })

    const topIps = await listTopPublicIps(db, { now: t0 })
    expect(topIps[0]).toMatchObject({ clientIp: '203.0.113.10', requestCount: 2, blocked: false })

    const reenabled = await resetTodayPublicUsage(db, { reenable: true, now: t0 })
    expect(reenabled.publicChatEnabled).toBe(true)
    expect(reenabled.trippedAt).toBeNull()
    expect(reenabled.trippedReason).toBeNull()

    const afterReset = await checkAndRecordPublicRequest(db, '198.51.100.20', t0)
    expect(afterReset.ok).toBe(true)
  })

  it('onStepEnd 增量记账在运行中途触发全站 Token 阈值时立即自动跳闸，并支持 IP 黑名单拦截与解封', async () => {
    await seedPublicModel()
    const t0 = new Date('2026-12-01T12:00:00.000Z')
    await saveAgentPublicPolicy(db, {
      publicChatEnabled: true,
      dailyRequestLimit: 100,
      dailyTokenLimit: 1000,
      maxStepsPerRun: 8,
    })

    const req = await checkAndRecordPublicRequest(db, '192.0.2.55', t0)
    expect(req.ok).toBe(true)
    if (!req.ok) throw new Error('Expected ok')

    const step1 = await recordIncrementalPublicTokens(db, {
      usageDate: req.usageDate,
      clientIp: '192.0.2.55',
      inputTokens: 400,
      outputTokens: 200,
      now: t0,
    })
    expect(step1).toEqual({ addedTokens: 600, tripped: false })

    const step2 = await recordIncrementalPublicTokens(db, {
      usageDate: req.usageDate,
      clientIp: '192.0.2.55',
      inputTokens: 300,
      outputTokens: 150,
      now: t0,
    })
    expect(step2).toEqual({ addedTokens: 450, tripped: true })

    const policy = await getAgentPublicPolicy(db)
    expect(policy.publicChatEnabled).toBe(false)
    expect(policy.trippedReason).toContain('Token')

    await blockIp(db, '192.0.2.55', 'Automated scraping')
    expect(await isIpBlocked(db, '192.0.2.55')).toBe(true)
    expect(await listBlockedIps(db)).toHaveLength(1)

    await resetTodayPublicUsage(db, { reenable: true, now: t0 })
    const blockedReq = await checkAndRecordPublicRequest(db, '192.0.2.55', t0)
    expect(blockedReq).toMatchObject({ ok: false, reason: 'blocked_ip', status: 403 })

    expect(await unblockIp(db, '192.0.2.55')).toBe(true)
    const unblockedReq = await checkAndRecordPublicRequest(db, '192.0.2.55', t0)
    expect(unblockedReq.ok).toBe(true)
  })

  it('作者写作规范存于独立表，与公开配额更新互不覆盖且绝不泄露到公开配额状态', async () => {
    await seedPublicModel()
    expect(await getAgentWritingMemory(db)).toBe('')

    const saved = await saveAgentWritingMemory(db, ' - 结论先行\r\n- 禁止空洞套话  ')
    expect(saved).toBe('- 结论先行\n- 禁止空洞套话')
    expect(await getAgentWritingMemory(db)).toBe('- 结论先行\n- 禁止空洞套话')

    await saveAgentPublicPolicy(db, {
      publicChatEnabled: true,
      dailyRequestLimit: 80,
      dailyTokenLimit: 20000,
      maxStepsPerRun: 5,
    })
    expect(await getAgentWritingMemory(db)).toBe('- 结论先行\n- 禁止空洞套话')

    await saveAgentWritingMemory(db, '- 仅保留技术细节')
    const policy = await getAgentPublicPolicy(db)
    expect(policy.publicChatEnabled).toBe(true)
    expect(policy.dailyRequestLimit).toBe(80)

    const publicStatus = await getPublicAgentQuotaStatus(db)
    expect(JSON.stringify(publicStatus)).not.toContain('仅保留技术细节')
    expect('writingMemory' in publicStatus).toBe(false)

    await expect(saveAgentWritingMemory(db, 'x'.repeat(4001))).rejects.toThrow()
  })
})
