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
 * 提取可信来源 IP，严禁在未显式信任代理边界时盲信客户端可伪造的代理头：
 * 1. 若配置了 `TRUST_PROXY_IP_HEADER`（如 `cf-connecting-ip` / `x-real-ip`），优先读取该受信任代理头；
 * 2. Vercel 环境下（`VERCEL=1`）信任平台注入的 `x-vercel-forwarded-for` 与 `x-real-ip`；
 * 3. 自托管显式开启 `TRUST_PROXY=1` 时取反代注入的 `x-real-ip` 或 `x-forwarded-for` 最右一跳（不盲信未声明的 `cf-connecting-ip`，防止客户端伪造头绕过黑名单）；
 * 4. 其余未声明代理边界的场景一律返回 `'unknown'`。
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

  if (environment.TRUST_PROXY === '1') {
    const realIp = sanitizeIp(request.headers.get('x-real-ip'))
    if (realIp) return realIp
    const proxyHop = lastFromList(request.headers.get('x-forwarded-for'))
    if (proxyHop) return proxyHop
  }

  return 'unknown'
}
