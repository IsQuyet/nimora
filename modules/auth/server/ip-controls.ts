import { desc, eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { UserFacingError } from '@/lib/server/user-facing-error'
import type { BlockedIpSummary } from '../model'
import { ipControls } from './schema'

export async function isIpBlocked(database: AppDatabase, clientIp: string): Promise<boolean> {
  const normalized = clientIp.trim().toLowerCase()
  if (!normalized || normalized === 'unknown') return false
  const [row] = await database
    .select({ ip: ipControls.ip })
    .from(ipControls)
    .where(eq(ipControls.ip, normalized))
    .limit(1)
  return Boolean(row)
}

export async function listBlockedIps(database: AppDatabase): Promise<BlockedIpSummary[]> {
  return database
    .select({
      ip: ipControls.ip,
      reason: ipControls.reason,
      createdAt: ipControls.createdAt,
    })
    .from(ipControls)
    .orderBy(desc(ipControls.createdAt), ipControls.ip)
}

export async function blockIp(
  database: AppDatabase,
  ip: string,
  reason = '',
): Promise<BlockedIpSummary> {
  const normalized = ip.trim().toLowerCase()
  if (!normalized || normalized === 'unknown' || !/^[0-9a-f:.]{3,64}$/.test(normalized)) {
    throw new UserFacingError('请输入合法的 IPv4 或 IPv6 地址。')
  }
  const now = new Date().toISOString()
  const cleanReason = reason.trim().slice(0, 200)
  const [saved] = await database
    .insert(ipControls)
    .values({ ip: normalized, reason: cleanReason, createdAt: now })
    .onConflictDoUpdate({
      target: ipControls.ip,
      set: { reason: cleanReason, createdAt: now },
    })
    .returning()
  return saved
}

export async function unblockIp(database: AppDatabase, ip: string): Promise<boolean> {
  const normalized = ip.trim().toLowerCase()
  const deleted = await database
    .delete(ipControls)
    .where(eq(ipControls.ip, normalized))
    .returning({ ip: ipControls.ip })
  return deleted.length > 0
}
