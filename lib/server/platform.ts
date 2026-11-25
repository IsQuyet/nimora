export type DeployMode = 'self-hosted' | 'serverless'

export type PlatformEnvironment = {
  deployMode: DeployMode
  hasPersistentDisk: boolean
  defaultSiteUrl?: string
  providerLabel: string
}

type SiteEnvironment = Readonly<Record<string, string | undefined>>

type PlatformAdapter = {
  id: string
  detect: (environment: SiteEnvironment) => boolean
  deployMode: DeployMode
  resolveSiteUrl: (environment: SiteEnvironment) => string | undefined
}

function normalizeHttpsUrl(host: string | undefined): string | undefined {
  const trimmed = host?.trim()
  if (!trimmed) return undefined
  return trimmed.startsWith('http://') || trimmed.startsWith('https://')
    ? trimmed
    : `https://${trimmed}`
}

const PLATFORM_ADAPTERS: readonly PlatformAdapter[] = [
  {
    id: 'vercel',
    detect: environment => environment.VERCEL === '1',
    deployMode: 'serverless',
    resolveSiteUrl(environment) {
      if (environment.VERCEL_ENV === 'production') {
        return normalizeHttpsUrl(environment.VERCEL_PROJECT_PRODUCTION_URL)
      }
      if (environment.VERCEL_ENV === 'preview') {
        return normalizeHttpsUrl(environment.VERCEL_URL)
      }
      return undefined
    },
  },
]

function parseDeployModeOverride(environment: SiteEnvironment): DeployMode | undefined {
  const configured = environment.NIMORA_DEPLOY_MODE?.trim()
  if (!configured) return undefined
  if (configured === 'self-hosted' || configured === 'serverless') {
    return configured
  }
  throw new Error('NIMORA_DEPLOY_MODE 必须是 self-hosted 或 serverless。')
}

/** 统一解析当前部署形态与平台兼容信息，隔离具体云平台环境变量。 */
export function resolvePlatformEnvironment(
  environment: SiteEnvironment = process.env,
): PlatformEnvironment {
  const override = parseDeployModeOverride(environment)
  const adapter = PLATFORM_ADAPTERS.find(entry => entry.detect(environment))
  const deployMode = override ?? adapter?.deployMode ?? 'self-hosted'

  return {
    deployMode,
    hasPersistentDisk: deployMode === 'self-hosted',
    defaultSiteUrl: adapter?.resolveSiteUrl(environment),
    providerLabel: adapter?.id ?? (override ?? 'local'),
  }
}

/** 判断当前运行环境是否具备可用的数据库配置（self-hosted 默认带嵌入式 PGlite）。 */
export function isDatabaseConfigured(environment: SiteEnvironment = process.env): boolean {
  if (environment.DATABASE_URL?.trim()) return true
  return resolvePlatformEnvironment(environment).hasPersistentDisk
}

/** 判断当前运行环境是否具备可持久化写入的图片媒体存储能力。 */
export function hasMediaUploadStorage(environment: SiteEnvironment = process.env): boolean {
  if (environment.S3_BUCKET?.trim()) return true
  return resolvePlatformEnvironment(environment).hasPersistentDisk
}
