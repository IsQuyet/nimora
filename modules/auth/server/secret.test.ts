// @vitest-environment node
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  getAuthSecret,
  getAuthSecretSource,
  initializeAuthSecret,
  stageRotatedAuthSecretFile,
} from './secret'
import { getAuthSecretPath } from '@/lib/server/data-paths'

let directory: string

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'nim-auth-secret-'))
  vi.stubEnv('DATABASE_PATH', join(directory, 'data', 'pgdata'))
})

afterEach(() => {
  vi.unstubAllEnvs()
  if (directory) rmSync(directory, { recursive: true })
})

describe('会话密钥的初始化与持久保存', () => {
  it('读取未初始化的密钥时不偷偷生成文件', () => {
    expect(getAuthSecret()).toBeNull()
    expect(existsSync(getAuthSecretPath())).toBe(false)
  })

  it('首次生成 32 字节随机密钥，重复初始化保留同一文件', () => {
    initializeAuthSecret()
    const secret = getAuthSecret()!
    const filename = getAuthSecretPath()
    const stored = readFileSync(filename, 'utf8')

    expect(Buffer.from(secret, 'base64url')).toHaveLength(32)
    expect(secret).toHaveLength(43)
    expect(filename).toBe(join(directory, 'data', 'auth-secret'))
    if (process.platform !== 'win32') {
      expect(statSync(filename).mode & 0o777).toBe(0o600)
    }

    initializeAuthSecret()

    expect(readFileSync(filename, 'utf8')).toBe(stored)
    expect(getAuthSecret()).toBe(secret)
  })

  it('已有密钥文件为空时明确失败，不生成新密钥覆盖它', () => {
    initializeAuthSecret()
    writeFileSync(getAuthSecretPath(), '')

    expect(() => getAuthSecret()).toThrow('会话密钥文件为空')
    expect(() => initializeAuthSecret()).toThrow('会话密钥文件为空')
    expect(readFileSync(getAuthSecretPath(), 'utf8')).toBe('')
  })

  it('优先使用 AUTH_SECRET 环境变量而不读取或创建本地密钥文件', () => {
    vi.stubEnv('AUTH_SECRET', '  env-secret-value-for-serverless  ')
    expect(getAuthSecretSource()).toBe('env')
    expect(getAuthSecret()).toBe('env-secret-value-for-serverless')
    expect(existsSync(getAuthSecretPath())).toBe(false)
    expect(() => stageRotatedAuthSecretFile()).toThrow('环境变量托管')
  })

  it('文件模式下支持原子预备与提交轮换本地密钥，取消时不影响原密钥', () => {
    expect(getAuthSecretSource()).toBe('unset')
    initializeAuthSecret()
    expect(getAuthSecretSource()).toBe('file')
    const initial = getAuthSecret()!

    const aborted = stageRotatedAuthSecretFile()
    expect(aborted.oldSecret).toBe(initial)
    expect(aborted.nextSecret).not.toBe(initial)
    expect(existsSync(aborted.stagedPath)).toBe(true)
    aborted.discard()
    expect(existsSync(aborted.stagedPath)).toBe(false)
    expect(getAuthSecret()).toBe(initial)

    const committed = stageRotatedAuthSecretFile()
    committed.commit()
    expect(existsSync(committed.stagedPath)).toBe(false)
    expect(getAuthSecret()).toBe(committed.nextSecret)
  })
})
