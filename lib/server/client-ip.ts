import 'server-only'

const MAX_IP_LENGTH = 64
const VALID_HEADER_NAME_PATTERN = /^[a-z0-9-]+$/

export type ClientIpProxyConfig = {
  mode: 'off' | 'standard' | 'header'
  customHeader?: string
}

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
 * 1. Vercel 环境下（`VERCEL=1`）自动信任平台注入的 `x-vercel-forwarded-for` 与 `x-real-ip`；
 * 2. 自托管在 `/admin/settings/access` 配置为 `header` 时，仅读取管理员指定的受信任代理头（如 `cf-connecting-ip`）；
 * 3. 自托管配置为 `standard` 时，读取反代注入的 `x-real-ip` 或 `x-forwarded-for` 最右一跳；
 * 4. 默认 `off` 或未配置时一律返回 `'unknown'`。
 */
export function resolveTrustedClientIp(
  request: Request,
  config?: ClientIpProxyConfig,
  environment: Readonly<Record<string, string | undefined>> = process.env,
): string {
  if (environment.VERCEL === '1') {
    const vercelIp =
      firstFromList(request.headers.get('x-vercel-forwarded-for')) ??
      sanitizeIp(request.headers.get('x-real-ip'))
    if (vercelIp) return vercelIp
  }

  if (config?.mode === 'header') {
    const headerName = config.customHeader?.trim().toLowerCase() ?? ''
    if (headerName && VALID_HEADER_NAME_PATTERN.test(headerName)) {
      const fromCustom = firstFromList(request.headers.get(headerName))
      if (fromCustom) return fromCustom
    }
    return 'unknown'
  }

  if (config?.mode === 'standard') {
    const realIp = sanitizeIp(request.headers.get('x-real-ip'))
    if (realIp) return realIp
    const proxyHop = lastFromList(request.headers.get('x-forwarded-for'))
    if (proxyHop) return proxyHop
  }

  return 'unknown'
}
