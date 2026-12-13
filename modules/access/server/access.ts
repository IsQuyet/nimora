import 'server-only'
import { redirect } from 'next/navigation'
import { routes } from '@/lib/routes'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { resolvePlatformEnvironment } from '@/lib/server/platform'
import { listTopPublicIps } from '@/modules/agent/server/usage-store'
import { withAdmin } from '@/modules/auth/server/admin'
import { getClientIpProxySettings, listBlockedIps } from '@/modules/auth/server/ip-controls'
import { createUserControlStore } from '@/modules/auth/server/users'
import type { AccessControlPageData } from '../model'

export async function getAccessControlData(database: AppDatabase): Promise<AccessControlPageData> {
  // 顺序读取以兼容 PGlite 单连接串行约束
  const users = await createUserControlStore(database).listUsers()
  const rawTopPublicIps = await listTopPublicIps(database)
  const blockedIps = await listBlockedIps(database)
  const proxySettings = await getClientIpProxySettings(database)
  const blockedSet = new Set(blockedIps.map(item => item.ip))
  const topPublicIps = rawTopPublicIps.map(item => ({
    ...item,
    blocked: blockedSet.has(item.clientIp),
  }))
  return {
    users,
    topPublicIps,
    blockedIps,
    proxySettings,
    platformManagedIp: resolvePlatformEnvironment().providerLabel === 'vercel',
  }
}

export async function getAdminAccessControlPageData(): Promise<AccessControlPageData> {
  const result = await withAdmin(() => withDatabase(database => getAccessControlData(database)))
  if (!result.authorized) redirect(routes.login)
  return result.value
}
