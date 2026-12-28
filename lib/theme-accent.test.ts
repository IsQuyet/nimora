// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  ACCENT_STORAGE_KEY,
  DEFAULT_BRAND_HUE,
  DEFAULT_PROJECT_ACCENT,
  applyAccentToDocument,
  buildAccentInitScript,
  normalizeAccentHue,
  normalizeAccentTheme,
  parseStoredAccent,
  readLocalAccentOverride,
  saveLocalAccentOverride,
} from './theme-accent'

describe('OKLCH 强调色偏好模型与首帧初始化', () => {
  beforeEach(() => {
    window.localStorage.clear()
    delete document.documentElement.dataset.accent
    document.documentElement.style.removeProperty('--accent-hue')
  })

  it('规范化色相角度并安全回退非法输入为纯中性默认', () => {
    expect(normalizeAccentHue(-20)).toBe(0)
    expect(normalizeAccentHue(420)).toBe(360)
    expect(normalizeAccentHue(249.6)).toBe(250)
    expect(normalizeAccentHue(Number.NaN)).toBe(DEFAULT_BRAND_HUE)

    expect(normalizeAccentTheme({ mode: 'hue', hue: 205.4 })).toEqual({ mode: 'hue', hue: 205 })
    expect(normalizeAccentTheme({ mode: 'neutral' })).toEqual({ mode: 'neutral' })
    expect(normalizeAccentTheme({ mode: 'neutral', hue: 164.2 })).toEqual({ mode: 'neutral', hue: 164 })
    expect(normalizeAccentTheme({ mode: 'unknown' })).toEqual(DEFAULT_PROJECT_ACCENT)
    expect(parseStoredAccent('not-json')).toBeNull()
  })

  it('本地覆盖与文档样式同步生效，清空覆盖时回退站点默认', () => {
    const siteDefault = { mode: 'hue' as const, hue: 250 }

    saveLocalAccentOverride({ mode: 'hue', hue: 155 }, siteDefault)
    expect(readLocalAccentOverride()).toEqual({ mode: 'hue', hue: 155 })
    expect(document.documentElement.dataset.accent).toBe('hue')
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('155')

    saveLocalAccentOverride({ mode: 'neutral' }, siteDefault)
    expect(readLocalAccentOverride()).toEqual({ mode: 'neutral' })
    expect(document.documentElement.dataset.accent).toBeUndefined()
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('')

    saveLocalAccentOverride(null, siteDefault)
    expect(readLocalAccentOverride()).toBeNull()
    expect(document.documentElement.dataset.accent).toBe('hue')
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('250')
  })

  it('首帧内联脚本遵循本地覆盖 > 站点默认 > 纯中性兜底，且不依赖 React 水合', () => {
    // 1. 无本地覆盖时采用站点默认
    const scriptWithSiteHue = buildAccentInitScript({ mode: 'hue', hue: 205 })
    new Function(scriptWithSiteHue)()
    expect(document.documentElement.dataset.accent).toBe('hue')
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('205')

    // 2. 本地设为纯中性时覆盖站点默认
    window.localStorage.setItem(ACCENT_STORAGE_KEY, JSON.stringify({ mode: 'neutral' }))
    new Function(scriptWithSiteHue)()
    expect(document.documentElement.dataset.accent).toBeUndefined()
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('')

    // 3. 本地设为自定义色相时覆盖站点纯中性默认
    window.localStorage.setItem(ACCENT_STORAGE_KEY, JSON.stringify({ mode: 'hue', hue: 350 }))
    applyAccentToDocument({ mode: 'neutral' })
    new Function(buildAccentInitScript({ mode: 'neutral' }))()
    expect(document.documentElement.dataset.accent).toBe('hue')
    expect(document.documentElement.style.getPropertyValue('--accent-hue')).toBe('350')
  })
})
