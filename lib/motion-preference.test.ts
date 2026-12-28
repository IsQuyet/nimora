// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_REDUCED_MOTION,
  REDUCED_MOTION_STORAGE_KEY,
  applyReducedMotionToDocument,
  buildReducedMotionInitScript,
  normalizeReducedMotion,
  readLocalReducedMotion,
  resolveReducedMotion,
  saveLocalReducedMotion,
  toMotionConfigMode,
} from './motion-preference'

describe('减弱动效本地偏好与首帧初始化', () => {
  beforeEach(() => {
    window.localStorage.clear()
    delete document.documentElement.dataset.reducedMotion
  })

  it('规范化枚举值并正确映射到 MotionConfig 模式', () => {
    expect(normalizeReducedMotion('reduce')).toBe('reduce')
    expect(normalizeReducedMotion('normal')).toBe('normal')
    expect(normalizeReducedMotion('system')).toBe('system')
    expect(normalizeReducedMotion('invalid')).toBe(DEFAULT_REDUCED_MOTION)

    expect(toMotionConfigMode('system')).toBe('user')
    expect(toMotionConfigMode('reduce')).toBe('always')
    expect(toMotionConfigMode('normal')).toBe('never')

    expect(resolveReducedMotion('system', false)).toBe(false)
    expect(resolveReducedMotion('system', true)).toBe(true)
    expect(resolveReducedMotion('reduce', false)).toBe(true)
    expect(resolveReducedMotion('normal', true)).toBe(false)
  })

  it('本地存取同步更新 html[data-reduced-motion]，回到 system 时清理存储与属性', () => {
    saveLocalReducedMotion('reduce')
    expect(readLocalReducedMotion()).toBe('reduce')
    expect(window.localStorage.getItem(REDUCED_MOTION_STORAGE_KEY)).toBe('reduce')
    expect(document.documentElement.dataset.reducedMotion).toBe('reduce')

    saveLocalReducedMotion('normal')
    expect(readLocalReducedMotion()).toBe('normal')
    expect(document.documentElement.dataset.reducedMotion).toBe('normal')

    saveLocalReducedMotion('system')
    expect(readLocalReducedMotion()).toBe('system')
    expect(window.localStorage.getItem(REDUCED_MOTION_STORAGE_KEY)).toBeNull()
    expect(document.documentElement.dataset.reducedMotion).toBeUndefined()
  })

  it('首帧内联脚本在无 React 水合前同步应用本地减弱动效偏好', () => {
    const script = buildReducedMotionInitScript()

    window.localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, 'reduce')
    new Function(script)()
    expect(document.documentElement.dataset.reducedMotion).toBe('reduce')

    window.localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, 'normal')
    new Function(script)()
    expect(document.documentElement.dataset.reducedMotion).toBe('normal')

    window.localStorage.setItem(REDUCED_MOTION_STORAGE_KEY, 'bogus')
    applyReducedMotionToDocument('reduce')
    new Function(script)()
    expect(document.documentElement.dataset.reducedMotion).toBeUndefined()
  })
})
