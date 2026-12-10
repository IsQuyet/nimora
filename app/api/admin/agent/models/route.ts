import { NextResponse } from 'next/server'
import { connection } from 'next/server'
import { getSharedDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { jsonError } from '@/lib/server/request-guards'
import { withAdmin } from '@/modules/auth/server/admin'
import { DEFAULT_LLM_PROTOCOL } from '@/modules/llm/model'
import { listEnabledModelOptions } from '@/modules/llm/server/runtime'

export const runtime = 'nodejs'

export async function GET() {
  await connection()
  const authorized = await withAdmin(async () => {
    if (!isDatabaseConfigured()) {
      return { configured: false, defaultModel: '', models: [] }
    }
    const database = await getSharedDatabase()
    const options = await listEnabledModelOptions(database)
    const defaultOption = options.find(item => item.isDefault) ?? options[0] ?? null
    return {
      configured: options.length > 0,
      protocol: defaultOption?.protocol ?? DEFAULT_LLM_PROTOCOL,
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
