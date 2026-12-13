import { desc, eq } from 'drizzle-orm'
import { resolveTrustedClientIp } from '@/lib/server/client-ip'
import type { AppDatabase } from '@/lib/server/database'
import { UserFacingError } from '@/lib/server/user-facing-error'
import {
  clientIpProxyInputSchema,
  DEFAULT_CLIENT_IP_PROXY_SETTINGS,
  type BlockedIpSummary,
  type ClientIpProxyMode,
  type ClientIpProxySettings,
} from '../model'
import { ipControls, ipProxySettings } from './schema'

const IP_PROXY_SETTINGS_KEY = 'default'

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

export async function getClientIpProxySettings(
  database: AppDatabase,
): Promise<ClientIpProxySettings> {
  const [row] = await database
    .select()
    .from(ipProxySettings)
    .where(eq(ipProxySettings.key, IP_PROXY_SETTINGS_KEY))
    .limit(1)
  if (!row) return { ...DEFAULT_CLIENT_IP_PROXY_SETTINGS }
  return {
    mode: row.mode,
    customHeader: row.customHeader,
    updatedAt: row.updatedAt,
  }
}

export async function saveClientIpProxySettings(
  database: AppDatabase,
  input: { mode: ClientIpProxyMode; customHeader?: string },
): Promise<ClientIpProxySettings> {
  const parsed = clientIpProxyInputSchema.safeParse(input)
  if (!parsed.success) {
    throw new UserFacingError('请输入合法的 HTTP 请求头名称（仅支持字母、数字与连字符）。')
  }
  const customHeader = parsed.data.mode === 'header' ? parsed.data.customHeader : ''
  const now = new Date().toISOString()
  const [saved] = await database
    .insert(ipProxySettings)
    .values({
      key: IP_PROXY_SETTINGS_KEY,
      mode: parsed.data.mode,
      customHeader,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: ipProxySettings.key,
      set: {
        mode: parsed.data.mode,
        customHeader,
        updatedAt: now,
      },
    })
    .returning()
  return {
    mode: saved.mode,
    customHeader: saved.customHeader,
    updatedAt: saved.updatedAt,
  }
}

export async function resolveRequestClientIp(
  database: AppDatabase,
  request: Request,
): Promise<string> {
  if (process.env.VERCEL === '1') {
    return resolveTrustedClientIp(request)
  }
  const settings = await getClientIpProxySettings(database)
  return resolveTrustedClientIp(request, settings)
}
