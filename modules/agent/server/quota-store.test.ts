// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { closeDatabaseConnections, type ManagedDatabase } from '@/lib/server/database'
import { user } from '@/modules/auth/server/schema'
import { createUserControlStore } from '@/modules/auth/server/users'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import {
  getAgentQuotaPolicy,
  getUserAgentQuotaStatus,
  reserveAgentQuotaSlot,
  saveAgentQuotaPolicy,
  settleAgentQuotaUsage,
} from './quota-store'

let shared: SharedTestDatabase
let db: ManagedDatabase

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

async function seedMember(id = 'user-member-1') {
  const now = new Date('2026-11-29T10:00:00.000Z')
  await db.insert(user).values({
    id,
    name: `Member ${id}`,
    email: `${id}@example.com`,
    emailVerified: true,
    image: null,
    createdAt: now,
    updatedAt: now,
  })
  return id
}

describe('PostgreSQL 原子 Quota 与并发短锁（quota-store）', () => {
  it('默认关闭公开对话，开启并保存策略后可持久化读取', async () => {
    const initial = await getAgentQuotaPolicy(db)
    expect(initial.publicChatEnabled).toBe(false)
    expect(initial.dailyRequestLimit).toBe(20)

    const saved = await saveAgentQuotaPolicy(db, {
      publicChatEnabled: true,
      dailyRequestLimit: 5,
      dailyTokenLimit: 4000,
      maxStepsPerRun: 6,
      cooldownSeconds: 10,
    })
    expect(saved.publicChatEnabled).toBe(true)
    expect(saved.dailyRequestLimit).toBe(5)
    expect(saved.dailyTokenLimit).toBe(4000)
    expect(saved.maxStepsPerRun).toBe(6)
    expect(saved.cooldownSeconds).toBe(10)
  })

  it('校验封禁状态、开启开关、90 秒单并发短锁、冷却时间与日配额耗尽', async () => {
    const userId = await seedMember('user-quota-1')
    const t0 = new Date('2026-11-29T10:00:00.000Z')

    // 未开启公开对话时拒绝且不扣次
    const disabled = await reserveAgentQuotaSlot(db, userId, t0)
    expect(disabled).toMatchObject({ ok: false, reason: 'disabled', status: 503 })

    await saveAgentQuotaPolicy(db, {
      publicChatEnabled: true,
      dailyRequestLimit: 2,
      dailyTokenLimit: 2000,
      maxStepsPerRun: 8,
      cooldownSeconds: 10,
    })

    // 首次占位成功
    const first = await reserveAgentQuotaSlot(db, userId, t0)
    expect(first.ok).toBe(true)

    // 未结算前并发第二次请求被单并发短锁拦截
    const concurrent = await reserveAgentQuotaSlot(db, userId, new Date(t0.getTime() + 1000))
    expect(concurrent).toMatchObject({ ok: false, reason: 'in_flight', status: 429 })

    // 结算释放锁并累加 Token，但若在冷却期 10s 内再发仍被 cooldown 拦截
    if (!first.ok) throw new Error('Expected reservation success')
    await settleAgentQuotaUsage(db, {
      userId,
      usageDate: first.usageDate,
      inputTokens: 500,
      outputTokens: 300,
      now: new Date(t0.getTime() + 2000),
    })

    const cooled = await reserveAgentQuotaSlot(db, userId, new Date(t0.getTime() + 5000))
    expect(cooled).toMatchObject({ ok: false, reason: 'cooldown', status: 429 })

    // 超过冷却期后第二次成功
    const second = await reserveAgentQuotaSlot(db, userId, new Date(t0.getTime() + 12_000))
    expect(second.ok).toBe(true)
    if (!second.ok) throw new Error('Expected second reservation success')
    await settleAgentQuotaUsage(db, {
      userId,
      usageDate: second.usageDate,
      inputTokens: 400,
      outputTokens: 200,
      now: new Date(t0.getTime() + 15_000),
    })

    // 达到日请求上限（2 次）后拦截
    const capped = await reserveAgentQuotaSlot(db, userId, new Date(t0.getTime() + 30_000))
    expect(capped).toMatchObject({ ok: false, reason: 'request_limit', status: 429 })

    const status = await getUserAgentQuotaStatus(db, userId, { now: new Date(t0.getTime() + 30_000) })
    expect(status.usedRequests).toBe(2)
    expect(status.remainingRequests).toBe(0)
    expect(status.usedTokens).toBe(1400)
    expect(status.remainingTokens).toBe(600)

    // 次日 UTC 零点后自动按新 usageDate 重置配额
    const nextDay = await reserveAgentQuotaSlot(db, userId, new Date('2026-11-30T00:01:00.000Z'))
    expect(nextDay.ok).toBe(true)

    // 异常退回请求次数与释放锁
    if (!nextDay.ok) throw new Error('Expected next day reservation')
    await settleAgentQuotaUsage(db, {
      userId,
      usageDate: nextDay.usageDate,
      refundRequest: true,
      now: new Date('2026-11-30T00:01:05.000Z'),
    })
    const refundedStatus = await getUserAgentQuotaStatus(db, userId, {
      now: new Date('2026-11-30T00:01:06.000Z'),
    })
    expect(refundedStatus.usedRequests).toBe(0)

    // 被管理员封禁后立即拒绝（403）
    await createUserControlStore(db).setUserStatus(userId, { status: 'blocked', note: 'abuse' })
    const blocked = await reserveAgentQuotaSlot(db, userId, new Date('2026-11-30T00:02:00.000Z'))
    expect(blocked).toMatchObject({ ok: false, reason: 'blocked', status: 403 })
  })

  it('90 秒并发短锁过期后即使未显式结算也能自动释放，且触发 Token 上限后禁止继续调用', async () => {
    const userId = await seedMember('user-quota-2')
    await saveAgentQuotaPolicy(db, {
      publicChatEnabled: true,
      dailyRequestLimit: 10,
      dailyTokenLimit: 1000,
      maxStepsPerRun: 8,
      cooldownSeconds: 0,
    })

    const t0 = new Date('2026-11-29T12:00:00.000Z')
    const r1 = await reserveAgentQuotaSlot(db, userId, t0)
    expect(r1.ok).toBe(true)

    // 91 秒后锁自动过期
    const r2 = await reserveAgentQuotaSlot(db, userId, new Date(t0.getTime() + 91_000))
    expect(r2.ok).toBe(true)
    if (!r2.ok) throw new Error('Expected expired lock recovery')

    await settleAgentQuotaUsage(db, {
      userId,
      usageDate: r2.usageDate,
      inputTokens: 700,
      outputTokens: 350,
      now: new Date(t0.getTime() + 92_000),
    })

    const tokenLimited = await reserveAgentQuotaSlot(db, userId, new Date(t0.getTime() + 93_000))
    expect(tokenLimited).toMatchObject({ ok: false, reason: 'token_limit', status: 429 })
  })
})
