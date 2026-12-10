import { NextResponse } from 'next/server'
import { connection } from 'next/server'
import { resolveTrustedClientIp } from '@/lib/server/client-ip'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { jsonError } from '@/lib/server/request-guards'
import { getPublicAgentQuotaStatus } from '@/modules/agent-policy/server/store'
import { getAuthSession } from '@/modules/auth/server/auth'
import { isIpBlocked } from '@/modules/auth/server/ip-controls'
import { listEnabledModelOptions } from '@/modules/llm/server/runtime'

export const runtime = 'nodejs'

export async function GET(request: Request) {
  await connection()
  if (!isDatabaseConfigured()) {
    return jsonError('Database (DATABASE_URL) is not configured.', 503)
  }

  const database = await getSharedDatabase()
  const clientIp = resolveTrustedClientIp(request)
  const ipBlocked = await isIpBlocked(database, clientIp)
  if (ipBlocked) {
    return jsonError('Your IP has been restricted from using AI chat.', 403)
  }

  const session = await getAuthSession()
  if (session?.blocked) {
    return jsonError('Your account has been restricted from using AI chat.', 403)
  }

  const quota = await getPublicAgentQuotaStatus(database, { blocked: false })
  const models = await listEnabledModelOptions(database, { publicOnly: true })
  const defaultModel = models.find(item => item.isDefault)?.modelId ?? models[0]?.modelId ?? ''
  return NextResponse.json(
    {
      quota,
      configured: quota.enabled && models.length > 0,
      defaultModel,
      models,
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
