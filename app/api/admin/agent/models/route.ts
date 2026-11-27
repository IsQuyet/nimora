import { NextResponse } from 'next/server'
import { connection } from 'next/server'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { listEnabledModelOptions } from '@/modules/agent/server/provider-store'
import { withAdmin } from '@/modules/auth/server/admin'
import { jsonAgentError } from '../guards'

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
    const defaultModel = options.find(item => item.isDefault)?.modelId ?? options[0]?.modelId ?? ''
    return {
      configured: options.length > 0,
      defaultModel,
      models: options,
    }
  })
  if (!authorized.authorized) {
    return jsonAgentError('Sign in as admin to inspect agent models.', 401)
  }
  return NextResponse.json(authorized.value, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
