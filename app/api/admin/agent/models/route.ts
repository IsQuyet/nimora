import { NextResponse } from 'next/server'
import { connection } from 'next/server'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { DEFAULT_AGENT_PROTOCOL } from '@/modules/agent/model'
import { jsonError } from '@/lib/server/request-guards'
import { listEnabledModelOptions } from '@/modules/agent/server/provider-store'
import { withAdmin } from '@/modules/auth/server/admin'

export const runtime = 'nodejs'

export async function GET() {
  await connection()
  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { configured: false, defaultModel: '', models: [] },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const authorized = await withAdmin(async () => {
    const database = await getSharedDatabase()
    const options = await listEnabledModelOptions(database)
    const defaultOption = options.find(item => item.isDefault) ?? options[0] ?? null
    return {
      configured: options.length > 0,
      protocol: defaultOption?.protocol ?? DEFAULT_AGENT_PROTOCOL,
      defaultModel: defaultOption?.modelId ?? '',
      models: options,
    }
  })
  if (!authorized.authorized) {
    return jsonError('Sign in as admin to inspect agent models.', 401)
  }
  return NextResponse.json(authorized.value, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
