// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { type ManagedDatabase } from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { blockIp, isIpBlocked, listBlockedIps, unblockIp } from './ip-controls'

let shared: SharedTestDatabase
let database: ManagedDatabase

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  await shared.reset()
  database = await shared.open()
})

afterEach(async () => {
  await database?.close()
})

afterAll(async () => {
  await shared?.close()
})

describe('IP 黑名单存储（auth/ip-controls）', () => {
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
})
