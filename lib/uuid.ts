function formatUuidFromBytes(bytes: Uint8Array): string {
  // RFC 4122 v4：version 位（0100）与 variant 位（10xx）
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80

  const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/**
 * 生成 RFC 4122 v4 UUID（兼容浏览器非安全上下文，例如局域网 HTTP）。
 * 在 `http://192.168.x.x` 下浏览器会隐藏 `crypto.randomUUID`，此时优先回退至 `crypto.getRandomValues`。
 */
export function createUuid(): string {
  const webCrypto = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined

  if (webCrypto && typeof webCrypto.randomUUID === 'function') {
    return webCrypto.randomUUID()
  }

  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    return formatUuidFromBytes(webCrypto.getRandomValues(new Uint8Array(16)))
  }

  const fallbackBytes = new Uint8Array(16)
  for (let i = 0; i < fallbackBytes.length; i += 1) {
    fallbackBytes[i] = Math.floor(Math.random() * 256)
  }
  return formatUuidFromBytes(fallbackBytes)
}
