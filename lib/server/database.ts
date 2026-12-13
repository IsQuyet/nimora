import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import type { PgDatabase, PgQueryResultHKT } from 'drizzle-orm/pg-core'
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres'
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite'
import { Pool } from 'pg'
import { getDatabaseTarget, isPostgresUrl } from './data-paths'
import { resolvePlatformEnvironment } from './platform'

const SETUP_ADVISORY_LOCK_KEY = 7283910421

export type AppDatabase = PgDatabase<PgQueryResultHKT, Record<string, unknown>>

export type ManagedDatabase = AppDatabase & {
  close(): Promise<void>
}

const SHARED_CONNECTIONS_KEY = Symbol.for('nimora.database.sharedConnections')
const SHUTDOWN_HOOKS_KEY = Symbol.for('nimora.database.shutdownHooks')

type GlobalWithSharedConnections = typeof globalThis & {
  [SHARED_CONNECTIONS_KEY]?: Map<string, Promise<ManagedDatabase>>
  [SHUTDOWN_HOOKS_KEY]?: boolean
}

// Next.js dev/Turbopack 会为 Route Handler 与 RSC 编译多个模块块；挂在 globalThis 上确保整个进程只持有同一个 PGlite / Pool 实例，避免多实例读写不同步。
const sharedConnections: Map<string, Promise<ManagedDatabase>> =
  (globalThis as GlobalWithSharedConnections)[SHARED_CONNECTIONS_KEY] ??
  ((globalThis as GlobalWithSharedConnections)[SHARED_CONNECTIONS_KEY] = new Map())

function readPoolMax(): number {
  const raw = process.env.DATABASE_POOL_MAX?.trim()
  if (raw) {
    const parsed = Number(raw)
    if (Number.isInteger(parsed) && parsed > 0) return parsed
  }
  return resolvePlatformEnvironment().deployMode === 'serverless' ? 3 : 10
}

async function createConnection(target: string): Promise<ManagedDatabase> {
  if (isPostgresUrl(target)) {
    const pool = new Pool({
      connectionString: target,
      max: readPoolMax(),
      connectionTimeoutMillis: 10_000,
      idleTimeoutMillis: 30_000,
    })
    let closed = false
    pool.on('error', error => {
      if (!closed) console.error('[db] PostgreSQL connection pool error:', error)
    })
    const database = drizzlePg(pool) as unknown as AppDatabase
    return Object.assign(database, {
      async close() {
        if (closed) return
        closed = true
        await pool.end()
      },
    })
  }

  if (!existsSync(join(/* turbopackIgnore: true */ target, 'PG_VERSION'))) {
    throw new Error('[db] Database is not initialized (PGlite).')
  }

  const client = await PGlite.create(/* turbopackIgnore: true */ target)
  let closed = false
  const database = drizzlePglite(client) as unknown as AppDatabase
  return Object.assign(database, {
    async close() {
      if (closed) return
      closed = true
      await client.close()
    },
  })
}

/** 在 PostgreSQL 目标上通过会话级咨询锁串行化多实例冷启动初始化（迁移与一次性 Seed）；PGlite 直接执行。 */
export async function withSetupAdvisoryLock<T>(
  target: string,
  operation: () => Promise<T>,
): Promise<T> {
  if (!isPostgresUrl(target)) {
    return operation()
  }

  const pool = new Pool({
    connectionString: target,
    max: 1,
    connectionTimeoutMillis: 10_000,
  })
  const client = await pool.connect()
  try {
    await client.query('SELECT pg_advisory_lock($1)', [SETUP_ADVISORY_LOCK_KEY])
    return await operation()
  } finally {
    try {
      await client.query('SELECT pg_advisory_unlock($1)', [SETUP_ADVISORY_LOCK_KEY])
    } catch {
      // 连接已断开时 PostgreSQL 会自动释放会话级咨询锁
    }
    client.release()
    await pool.end()
  }
}

export async function initializeDatabase(target = getDatabaseTarget()) {
  if (isPostgresUrl(target)) {
    const pool = new Pool({
      connectionString: target,
      max: 1,
      connectionTimeoutMillis: 10_000,
    })
    try {
      const { migrate } = await import('drizzle-orm/node-postgres/migrator')
      await migrate(drizzlePg(pool), { migrationsFolder: './drizzle' })
    } finally {
      await pool.end()
    }
    return
  }

  mkdirSync(/* turbopackIgnore: true */ target, { recursive: true })
  const client = await PGlite.create(/* turbopackIgnore: true */ target)
  try {
    const { migrate } = await import('drizzle-orm/pglite/migrator')
    await migrate(drizzlePglite(client), { migrationsFolder: './drizzle' })
  } finally {
    await client.close()
  }
}

export async function openDatabase(target = getDatabaseTarget()): Promise<ManagedDatabase> {
  return createConnection(target)
}

function ensureShutdownHooks() {
  const globalStore = globalThis as GlobalWithSharedConnections
  if (globalStore[SHUTDOWN_HOOKS_KEY]) return
  globalStore[SHUTDOWN_HOOKS_KEY] = true

  const handleSignal = (signal: NodeJS.Signals) => {
    const hadOtherListeners = process.listenerCount(signal) > 0
    void closeDatabaseConnections().finally(() => {
      if (!hadOtherListeners) {
        process.exit(signal === 'SIGINT' ? 130 : 143)
      }
    })
  }

  process.once('SIGINT', () => handleSignal('SIGINT'))
  process.once('SIGTERM', () => handleSignal('SIGTERM'))
  process.once('beforeExit', () => {
    void closeDatabaseConnections()
  })
}

export async function getSharedDatabase(target = getDatabaseTarget()): Promise<ManagedDatabase> {
  ensureShutdownHooks()
  let pending = sharedConnections.get(target)
  if (!pending) {
    pending = createConnection(target).catch(error => {
      sharedConnections.delete(target)
      throw error
    })
    sharedConnections.set(target, pending)
  }
  return pending
}

/** 关闭当前进程内缓存的共享数据库连接（主要用于测试清理或切换环境变量）。 */
export async function closeDatabaseConnections() {
  const entries = Array.from(sharedConnections.values())
  sharedConnections.clear()
  for (const pending of entries) {
    try {
      const connection = await pending
      await connection.close()
    } catch {
      // 忽略创建期已经失败的连接。
    }
  }
}

/** 在数据库上下文内执行异步操作；显式传入目标连接时会在操作完成后关闭本次连接。 */
export async function withDatabase<T>(
  operation: (database: AppDatabase) => Promise<T> | T,
  target?: string,
): Promise<Awaited<T>> {
  if (target !== undefined) {
    const database = await openDatabase(target)
    try {
      return await operation(database)
    } finally {
      await database.close()
    }
  }

  const database = await getSharedDatabase()
  return await operation(database)
}
