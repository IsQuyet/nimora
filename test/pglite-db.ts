import { once } from 'node:events'
import { createServer } from 'node:net'
import { PGlite } from '@electric-sql/pglite'
import { PGLiteSocketServer } from '@electric-sql/pglite-socket'
import { closeDatabaseConnections, initializeDatabase, openDatabase, type ManagedDatabase } from '@/lib/server/database'

async function freePort() {
  const listener = createServer()
  listener.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  const address = listener.address()
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral port for test database.')
  }
  await new Promise<void>((resolve, reject) => listener.close(error => (error ? reject(error) : resolve())))
  return address.port
}

export type SharedTestDatabase = {
  url: string
  /** 清空 public schema 全部业务表并重置自增序列，保留表结构、索引与迁移触发器。 */
  reset(): Promise<void>
  open(): Promise<ManagedDatabase>
  close(): Promise<void>
}

/**
 * 为单个测试文件启动一次跨用例复用的内存 PGlite + Socket 服务。
 * 建表迁移只在文件启动跑一次，用例间通过 TRUNCATE 隔离，避免反复读写磁盘临时集群引发超时。
 */
export async function startSharedTestDatabase(): Promise<SharedTestDatabase> {
  const port = await freePort()
  const pglite = new PGlite()
  const pgServer = new PGLiteSocketServer({ db: pglite, port, host: '127.0.0.1', maxConnections: 10 })
  await pgServer.start()
  const url = `postgres://postgres:postgres@127.0.0.1:${port}/postgres`
  await initializeDatabase(url)

  return {
    url,
    async reset() {
      const { rows } = await pglite.query<{ tablename: string }>(
        "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename",
      )
      if (rows.length === 0) return
      const tables = rows.map(row => `"${row.tablename.replace(/"/g, '""')}"`).join(', ')
      await pglite.exec(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`)
    },
    open() {
      return openDatabase(url)
    },
    async close() {
      await closeDatabaseConnections()
      await pgServer.stop()
      await pglite.close()
    },
  }
}
