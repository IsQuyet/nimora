import { z } from 'zod'
import {
  ensureDevLoginChallenge,
  isDevTerminalAuthEnabled,
  mintDevSessionCookie,
  verifyDevLoginCode,
} from '@/modules/auth/server/dev-auth'

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' } as const

const devLoginRequestSchema = z.union([
  z.object({
    action: z.literal('issue'),
  }),
  z.object({
    action: z.literal('verify').optional(),
    code: z.string().trim().min(1).max(32),
    role: z.enum(['admin', 'member']).default('admin'),
  }),
])

function isSameHostOrigin(request: Request): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return true
  const expectedHost =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.trim() ||
    (() => {
      try {
        return new URL(request.url).host
      } catch {
        return ''
      }
    })()
  if (!expectedHost) return false
  try {
    return new URL(origin).host.toLowerCase() === expectedHost.toLowerCase()
  } catch {
    return false
  }
}

export function GET() {
  return new Response(null, { status: 404, headers: NO_STORE_HEADERS })
}

export async function POST(request: Request) {
  if (!isDevTerminalAuthEnabled()) {
    return new Response(null, { status: 404, headers: NO_STORE_HEADERS })
  }

  if (!isSameHostOrigin(request)) {
    return Response.json(
      { status: 'forbidden', error: 'Origin mismatch.' },
      { status: 403, headers: NO_STORE_HEADERS },
    )
  }

  let rawBody: unknown
  try {
    rawBody = await request.json()
  } catch {
    return Response.json(
      { status: 'invalid', error: 'Invalid request body.' },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  const parsed = devLoginRequestSchema.safeParse(rawBody)
  if (!parsed.success) {
    return Response.json(
      { status: 'invalid', error: 'Invalid request parameters.' },
      { status: 400, headers: NO_STORE_HEADERS },
    )
  }

  if (parsed.data.action === 'issue') {
    const issued = ensureDevLoginChallenge({ forceRefresh: true })
    if (!issued) {
      return new Response(null, { status: 404, headers: NO_STORE_HEADERS })
    }
    // 绝不把口令明文放进 HTTP 响应；口令只出现在运行 dev server 的终端 stdout 中。
    return Response.json(
      { status: 'issued', expiresInSeconds: issued.expiresInSeconds },
      { status: 200, headers: NO_STORE_HEADERS },
    )
  }

  const verified = verifyDevLoginCode(parsed.data.code)
  if (!verified.ok) {
    return Response.json(
      { status: verified.reason },
      { status: 401, headers: NO_STORE_HEADERS },
    )
  }

  try {
    const { setCookie } = await mintDevSessionCookie(parsed.data.role, request)
    return Response.json(
      { status: 'ok', role: parsed.data.role },
      {
        status: 200,
        headers: {
          ...NO_STORE_HEADERS,
          'Set-Cookie': setCookie,
        },
      },
    )
  } catch {
    return Response.json(
      { status: 'error', error: 'Unable to mint development session.' },
      { status: 500, headers: NO_STORE_HEADERS },
    )
  }
}
