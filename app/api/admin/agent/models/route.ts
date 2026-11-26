import { NextResponse } from 'next/server'
import { connection } from 'next/server'
import { fetchAvailableAgentModels } from '@/modules/agent/server/provider'
import { withAdmin } from '@/modules/auth/server/admin'
import { jsonAgentError } from '../guards'

export const runtime = 'nodejs'

export async function GET() {
  await connection()
  const authorized = await withAdmin(async () => fetchAvailableAgentModels())
  if (!authorized.authorized) {
    return jsonAgentError('Sign in as admin to inspect agent models.', 401)
  }
  return NextResponse.json(authorized.value, {
    headers: { 'Cache-Control': 'no-store' },
  })
}
