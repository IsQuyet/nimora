// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  hasMediaUploadStorage,
  isDatabaseConfigured,
  resolvePlatformEnvironment,
} from './platform'

describe('平台兼容层与运行形态识别', () => {
  it('默认没有任何平台信号时按 self-hosted 有持久盘运行', () => {
    const resolved = resolvePlatformEnvironment({})
    expect(resolved).toEqual({
      deployMode: 'self-hosted',
      hasPersistentDisk: true,
      defaultSiteUrl: undefined,
      providerLabel: 'local',
    })
    expect(isDatabaseConfigured({})).toBe(true)
    expect(hasMediaUploadStorage({})).toBe(true)
  })

  it('Vercel 平台信号归类为 serverless 且提取对应默认域名', () => {
    const env = {
      VERCEL: '1',
      VERCEL_ENV: 'production',
      VERCEL_PROJECT_PRODUCTION_URL: 'nimora.example.app',
    }
    const resolved = resolvePlatformEnvironment(env)
    expect(resolved).toEqual({
      deployMode: 'serverless',
      hasPersistentDisk: false,
      defaultSiteUrl: 'https://nimora.example.app',
      providerLabel: 'vercel',
    })
    expect(isDatabaseConfigured(env)).toBe(false)
    expect(hasMediaUploadStorage(env)).toBe(false)
    expect(isDatabaseConfigured({ ...env, DATABASE_URL: 'postgres://db.test/app' })).toBe(true)
    expect(hasMediaUploadStorage({ ...env, S3_BUCKET: 'media-bucket' })).toBe(true)
  })

  it('NIMORA_DEPLOY_MODE 显式配置优先级高于平台信号，非法值明确报错', () => {
    expect(resolvePlatformEnvironment({ NIMORA_DEPLOY_MODE: 'serverless' })).toEqual({
      deployMode: 'serverless',
      hasPersistentDisk: false,
      defaultSiteUrl: undefined,
      providerLabel: 'serverless',
    })
    expect(resolvePlatformEnvironment({ VERCEL: '1', NIMORA_DEPLOY_MODE: 'self-hosted' }).hasPersistentDisk).toBe(true)
    expect(() => resolvePlatformEnvironment({ NIMORA_DEPLOY_MODE: 'invalid' })).toThrow('NIMORA_DEPLOY_MODE')
  })
})
