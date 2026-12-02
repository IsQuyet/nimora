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

/**
 * 提取 WHATWG URL 解析出的 IPv4-mapped IPv6 地址（点分与十六进制两种形式，如 `::ffff:a9fe:a9fe`、`::ffff:127.0.0.1`），
 * 还原为标准点分十进制 IPv4 字符串以统一执行元数据/内网黑名单校验。
 */
function extractMappedIpv4(host: string): string | null {
  const dotted = /^::ffff:(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/i.exec(host)
  if (dotted && isIP(dotted[1]) === 4) return dotted[1]

  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(host)
  if (hex) {
    const hi = Number.parseInt(hex[1], 16)
    const lo = Number.parseInt(hex[2], 16)
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
  }

  return null
}

function isLinkLocalIp(host: string): boolean {
  if (host.startsWith('169.254.')) return true
  if (/^fe[89ab][0-9a-f]:/i.test(host)) return true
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
    return host === '::' || host.startsWith('fc') || host.startsWith('fd')
  }
  return false
}

/**
 * 校验后台配置的出站服务地址（AI baseUrl / S3 endpoint / 评论 Webhook）：
 * - 始终阻断云元数据地址与链路本地网段（含 IPv4-mapped IPv6 十六进制形式），防范 SSRF 窃取云实例凭据；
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
  const mappedIpv4 = extractMappedIpv4(host)
  const effectiveHosts = mappedIpv4 ? [host, mappedIpv4] : [host]

  if (effectiveHosts.some(h => BLOCKED_METADATA_HOSTS.has(h) || isLinkLocalIp(h))) {
    return { ok: false, message: '出于安全策略，不允许连接云元数据或链路本地地址。' }
  }

  const platform = resolvePlatformEnvironment(environment)
  if (platform.deployMode === 'serverless' && effectiveHosts.some(isLoopbackOrPrivateIp)) {
    return { ok: false, message: 'Serverless 部署环境不允许连接回环或内网地址。' }
  }

  return { ok: true, url: parsed }
}
