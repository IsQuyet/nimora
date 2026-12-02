import 'server-only'

const MAX_IP_LENGTH = 64

function sanitizeIp(raw: string | null | undefined): string | null {
  if (!raw) return null
  const candidate = raw.trim().replace(/^\[|\]$/g, '')
  if (!candidate || candidate.length > MAX_IP_LENGTH) return null
  // 仅允许合法 IPv4 / IPv6 字符集，避免日志或存储键注入
  if (!/^[0-9a-fA-F:.]+$/.test(candidate)) return null
  return candidate.toLowerCase()
}

function firstFromList(header: string | null): string | null {
  if (!header) return null
  for (const part of header.split(',')) {
    const cleaned = sanitizeIp(part)
    if (cleaned) return cleaned
  }
  return null
}

function lastFromList(header: string | null): string | null {
  if (!header) return null
  const parts = header.split(',').reverse()
  for (const part of parts) {
    const cleaned = sanitizeIp(part)
    if (cleaned) return cleaned
  }
  return null
}

/**
 * 提取可信来源 IP，避免盲信可被客户端伪造的 `X-Forwarded-For` 首跳：
 * 1. 若配置了 `TRUST_PROXY_IP_HEADER`（如 `cf-connecting-ip` / `x-real-ip`），优先读取该受信任代理头；
 * 2. Vercel 环境下优先信任平台注入的 `x-vercel-forwarded-for` 与 `x-real-ip`；
 * 3. Cloudflare 环境下读取 `cf-connecting-ip`；
 * 4. 自托管配置 `TRUST_PROXY=1` 时取 `x-real-ip` 或 `x-forwarded-for` 最右（离反代最近）一跳；
 * 5. 其余场景退回 `x-real-ip` 或 `'unknown'`，绝不直接信任无校验的左起伪造头。
 */
export function resolveTrustedClientIp(
  request: Request,
  environment: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const explicitHeader = environment.TRUST_PROXY_IP_HEADER?.trim().toLowerCase()
  if (explicitHeader) {
    const fromExplicit = firstFromList(request.headers.get(explicitHeader))
    if (fromExplicit) return fromExplicit
  }

  if (environment.VERCEL === '1') {
    const vercelIp =
      firstFromList(request.headers.get('x-vercel-forwarded-for')) ??
      sanitizeIp(request.headers.get('x-real-ip'))
    if (vercelIp) return vercelIp
  }

  const cfIp = sanitizeIp(request.headers.get('cf-connecting-ip'))
  if (cfIp) return cfIp

  const realIp = sanitizeIp(request.headers.get('x-real-ip'))
  if (realIp) return realIp

  if (environment.TRUST_PROXY === '1') {
    const proxyHop = lastFromList(request.headers.get('x-forwarded-for'))
    if (proxyHop) return proxyHop
  }

  return 'unknown'
}
