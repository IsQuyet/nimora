import { isIP } from 'node:net'
import { resolvePlatformEnvironment } from './platform'

const BLOCKED_METADATA_HOSTS = new Set([
  '169.254.169.254',
  '169.254.170.2',
  '100.100.100.200',
  'metadata.google.internal',
  'metadata.goog',
  'fd00:ec2::254',
])

function normalizeHostname(raw: string): string {
  const lower = raw.trim().toLowerCase()
  return lower.startsWith('[') && lower.endsWith(']') ? lower.slice(1, -1) : lower
}

function isLinkLocalIp(host: string): boolean {
  if (host.startsWith('169.254.')) return true
  if (host.startsWith('fe80:')) return true
  return false
}

function isLoopbackOrPrivateIp(host: string): boolean {
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '0.0.0.0') {
    return true
  }
  const ipVersion = isIP(host)
  if (ipVersion === 4) {
    const parts = host.split('.').map(Number)
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true
    if (parts[0] === 192 && parts[1] === 168) return true
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true
    return false
  }
  if (ipVersion === 6) {
    return host === '::' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('::ffff:127.')
  }
  return false
}

/**
 * 校验后台配置的出站服务地址（AI baseUrl / S3 endpoint）：
 * - 始终阻断云元数据地址与链路本地网段，防范 SSRF 窃取云实例凭据；
 * - 在 serverless 环境额外阻断回环与内网保留地址（self-hosted 保留本地 Ollama/MinIO 兼容）。
 */
export function validateOutboundEndpointUrl(
  rawUrl: string,
  environment: Readonly<Record<string, string | undefined>> = process.env,
): { ok: true; url: URL } | { ok: false; message: string } {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    return { ok: false, message: '请输入有效的 HTTP 或 HTTPS 地址。' }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, message: '仅支持 http:// 或 https:// 协议。' }
  }

  const host = normalizeHostname(parsed.hostname)
  if (!host) {
    return { ok: false, message: '地址缺少有效主机名。' }
  }
  if (BLOCKED_METADATA_HOSTS.has(host) || isLinkLocalIp(host)) {
    return { ok: false, message: '出于安全策略，不允许连接云元数据或链路本地地址。' }
  }

  const platform = resolvePlatformEnvironment(environment)
  if (platform.deployMode === 'serverless' && isLoopbackOrPrivateIp(host)) {
    return { ok: false, message: 'Serverless 部署环境不允许连接回环或内网地址。' }
  }

  return { ok: true, url: parsed }
}
