import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { resolvePlatformEnvironment } from './platform'

const POSTGRES_URL_PATTERN = /^postgres(?:ql)?:\/\//i

export function isPostgresUrl(value: string) {
  return POSTGRES_URL_PATTERN.test(value.trim())
}

export function getDatabaseUrl() {
  const url = process.env.DATABASE_URL?.trim()
  if (!url) return null
  if (!isPostgresUrl(url)) {
    throw new Error('DATABASE_URL must start with postgres:// or postgresql://.')
  }
  return url
}

export function getLocalDatabasePath() {
  const configured = process.env.DATABASE_PATH?.trim()
  return resolve(/* turbopackIgnore: true */ configured || '.data/pgdata')
}

export function getDatabaseTarget() {
  const databaseUrl = getDatabaseUrl()
  if (databaseUrl) return databaseUrl
  if (!resolvePlatformEnvironment().hasPersistentDisk) {
    throw new Error('DATABASE_URL must be set in a serverless environment without persistent disk.')
  }
  return getLocalDatabasePath()
}

/** 生成可安全写入日志的数据库描述：PostgreSQL 连接串一律屏蔽；PGlite 在生产隐藏路径，非生产仅显示工作区内相对路径。 */
export function describeDatabaseTarget(target: string, options?: { verbose?: boolean }) {
  if (isPostgresUrl(target)) return 'PostgreSQL'
  if (!options?.verbose) return 'PGlite'

  const relativePath = relative(/* turbopackIgnore: true */ process.cwd(), resolve(/* turbopackIgnore: true */ target))
  if (!relativePath) return 'PGlite (.)'
  if (relativePath.startsWith('..') || isAbsolute(relativePath)) return 'PGlite'
  return `PGlite (${relativePath.replace(/\\/g, '/')})`
}

export function getDataDirectory() {
  const explicit = process.env.DATA_DIR?.trim()
  if (explicit) return resolve(/* turbopackIgnore: true */ explicit)
  return dirname(/* turbopackIgnore: true */ getLocalDatabasePath())
}

export function getAuthSecretPath() {
  return join(/* turbopackIgnore: true */ getDataDirectory(), 'auth-secret')
}

export function getMediaDirectory() {
  return join(/* turbopackIgnore: true */ getDataDirectory(), 'media')
}
