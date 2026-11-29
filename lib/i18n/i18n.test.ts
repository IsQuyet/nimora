import { describe, expect, it } from 'vitest'
import {
  enMessages,
  formatDate,
  formatDateTime,
  formatYearMonth,
  getMessages,
  LOCALE_META,
  MESSAGES_BY_LOCALE,
  resolveEffectiveLocale,
  resolveLocaleFromAcceptLanguage,
  SUPPORTED_LOCALES,
  zhMessages,
} from './index'

function collectLeafShapes(value: unknown, prefix = ''): Record<string, string> {
  const result: Record<string, string> = {}
  if (typeof value === 'string') {
    result[prefix] = 'string'
    return result
  }
  if (typeof value === 'function') {
    result[prefix] = 'function'
    return result
  }
  if (Array.isArray(value)) {
    result[prefix] = `array:${value.length}`
    return result
  }
  if (value && typeof value === 'object') {
    for (const [key, nested] of Object.entries(value)) {
      const nextKey = prefix ? `${prefix}.${key}` : key
      Object.assign(result, collectLeafShapes(nested, nextKey))
    }
  }
  return result
}

describe('i18n 词典一致性与区域解析', () => {
  it('enMessages 与 zhMessages 的全部键路径和值类型完全一致且无空文案', () => {
    const enShapes = collectLeafShapes(enMessages)
    const zhShapes = collectLeafShapes(zhMessages)
    expect(zhShapes).toEqual(enShapes)

    function assertNonEmpty(value: unknown) {
      if (typeof value === 'string') {
        expect(value.trim().length).toBeGreaterThan(0)
        return
      }
      if (Array.isArray(value)) {
        expect(value.length).toBeGreaterThan(0)
        value.forEach(item => assertNonEmpty(item))
        return
      }
      if (value && typeof value === 'object') {
        Object.values(value).forEach(nested => assertNonEmpty(nested))
      }
    }
    assertNonEmpty(enMessages)
    assertNonEmpty(zhMessages)
  })

  it('按 cookie > 站点默认配置 > Accept-Language 解析有效语言并格式化日期', () => {
    expect(
      resolveEffectiveLocale({
        cookieLocale: 'zh',
        siteDefault: 'en',
        acceptLanguage: 'en-US,en;q=0.9',
      }),
    ).toEqual({ locale: 'zh', preference: 'zh' })

    expect(
      resolveEffectiveLocale({
        cookieLocale: null,
        siteDefault: 'auto',
        acceptLanguage: 'zh-CN,zh;q=0.9,en;q=0.8',
      }),
    ).toEqual({ locale: 'zh', preference: 'auto' })

    expect(
      resolveEffectiveLocale({
        cookieLocale: null,
        siteDefault: 'auto',
        acceptLanguage: 'en-US,en;q=0.9',
      }),
    ).toEqual({ locale: 'en', preference: 'auto' })

    expect(formatDate('2026-11-29T10:00:00.000Z', 'zh')).toContain('2026')
    expect(formatDateTime('2026-11-29T10:00:00.000Z', 'en')).toContain('2026')
    expect(formatYearMonth('2026-11', 'zh')).toContain('2026')
    expect(formatYearMonth('2026-11', 'en')).toContain('2026')
    expect(resolveLocaleFromAcceptLanguage('zh-TW,zh;q=0.9,en;q=0.8')).toBe('zh')
    expect(resolveLocaleFromAcceptLanguage('ja-JP,fr;q=0.8')).toBe('en')
  })

  it('LOCALE_META 与 MESSAGES_BY_LOCALE 完整覆盖所有 SUPPORTED_LOCALES', () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect(LOCALE_META[locale].intlTag.length).toBeGreaterThan(0)
      expect(LOCALE_META[locale].nativeLabel.length).toBeGreaterThan(0)
      expect(LOCALE_META[locale].agentReplyRule.length).toBeGreaterThan(0)
      expect(MESSAGES_BY_LOCALE[locale]).toBe(getMessages(locale))
    }
  })
})
