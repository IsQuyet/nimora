import { NextResponse } from 'next/server'
import { connection } from 'next/server'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { listEnabledModelOptions } from '@/modules/agent/server/provider-store'
import { getUserAgentQuotaStatus } from '@/modules/agent/server/quota-store'
import { withAuthUser } from '@/modules/auth/server/user'
import { jsonAgentError } from '../../admin/agent/guards'

export const runtime = 'nodejs'

export async function GET() {
  await connection()
  if (!isDatabaseConfigured()) {
    return jsonAgentError('Database (DATABASE_URL) is not configured.', 503)
  }

  const authorized = await withAuthUser(async authSession => {
    const database = await getSharedDatabase()
    const [quota, models] = await Promise.all([
      getUserAgentQuotaStatus(database, authSession.user.id, { blocked: authSession.blocked }),
      listEnabledModelOptions(database, { publicOnly: true }),
    ])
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
  })

  if (!authorized.authorized) {
    return authorized.reason === 'blocked'
      ? jsonAgentError('Your account has been restricted from using AI chat.', 403)
      : jsonAgentError('Sign in with GitHub to inspect AI quota.', 401)
  }

  return authorized.value
}
