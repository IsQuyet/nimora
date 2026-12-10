// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { closeDatabaseConnections, type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { blockIp, isIpBlocked, listBlockedIps, unblockIp } from './ip-controls'
import { account, user } from './schema'
import { createUserControlStore } from './users'

let shared: SharedTestDatabase
let database: ManagedDatabase

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  vi.stubEnv('ADMIN_GITHUB_ID', '1234')
  database = await shared.open()
})

afterEach(async () => {
  await database?.close()
  await closeDatabaseConnections()
  vi.unstubAllEnvs()
})

afterAll(async () => {
  await shared?.close()
})

async function seedUser(id: string, name: string, githubId: string) {
  const now = new Date('2026-11-29T00:00:00Z')
  await database.insert(user).values({
    id,
    name,
    email: `${id}@example.test`,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  })
  await database.insert(account).values({
    id: `acc-${id}`,
    accountId: githubId,
    providerId: 'github',
    userId: id,
    createdAt: now,
    updatedAt: now,
  })
}

describe('站点用户封禁与 IP 黑名单存储', () => {
  it('支持标准化 IPv4/IPv6 拉黑、查询与解封，并拒绝非法输入', async () => {
    await expect(blockIp(database, 'unknown', 'bad')).rejects.toThrow('合法')
    await expect(blockIp(database, 'not-an-ip!', 'bad')).rejects.toThrow('合法')

    expect(await isIpBlocked(database, 'unknown')).toBe(false)
    expect(await isIpBlocked(database, '203.0.113.42')).toBe(false)

    await blockIp(database, ' 2001:DB8::1 ', 'Abuse')
    expect(await isIpBlocked(database, '2001:db8::1')).toBe(true)

    const list = await listBlockedIps(database)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ ip: '2001:db8::1', reason: 'Abuse' })

    expect(await unblockIp(database, '2001:DB8::1')).toBe(true)
    expect(await isIpBlocked(database, '2001:db8::1')).toBe(false)
  })

  it('区分管理员与普通成员，支持拉黑和解封普通成员并禁止拉黑管理员', async () => {
    await seedUser('u-admin', 'Admin', '1234')
    await seedUser('u-member', 'Member', '5678')

    const store = createUserControlStore(database)
    const initial = await store.listUsers()
    expect(initial.find(item => item.id === 'u-admin')?.isAdmin).toBe(true)
    expect(initial.find(item => item.id === 'u-member')).toMatchObject({
      isAdmin: false,
      status: 'active',
    })

    expect(await store.setUserStatus('u-admin', { status: 'blocked', note: 'nope' })).toEqual({ status: 'forbidden' })
    expect(await store.setUserStatus('missing', { status: 'blocked' })).toEqual({ status: 'missing' })

    const blocked = await store.setUserStatus('u-member', { status: 'blocked', note: 'Spam' })
    expect(blocked).toMatchObject({ status: 'success', user: { id: 'u-member', status: 'blocked', note: 'Spam' } })

    const unblocked = await store.setUserStatus('u-member', { status: 'active', note: '' })
    expect(unblocked).toMatchObject({ status: 'success', user: { id: 'u-member', status: 'active', note: '' } })
  })
})
