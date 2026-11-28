import { dirname, join, resolve } from 'node:path'
import { resolvePlatformEnvironment } from './platform'

const POSTGRES_URL_PATTERN = /^postgres(?:ql)?:\/\//i

export function isPostgresUrl(value: string) {
  return POSTGRES_URL_PATTERN.test(value.trim())
}

export function getDatabaseUrl() {
  const url = process.env.DATABASE_URL?.trim()
  if (!url) return null
  if (!isPostgresUrl(url)) {
    throw new Error('DATABASE_URL 必须以 postgres:// 或 postgresql:// 开头。')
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
    throw new Error('无持久化磁盘环境（serverless）必须设置 DATABASE_URL。')
  }
  return getLocalDatabasePath()
}

/** 生成可安全写入日志的数据库描述：PostgreSQL 连接串含凭据，一律不回显；嵌入式 PGlite 仅显示本地目录。 */
export function describeDatabaseTarget(target: string) {
  return isPostgresUrl(target) ? 'PostgreSQL' : `PGlite（${target}）`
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
