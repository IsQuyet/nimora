import { loadEnvConfig } from '@next/env'
import { getMediaDirectory } from '@/lib/server/data-paths'
import { closeDatabaseConnections, withDatabase } from '@/lib/server/database'
import { migrateLocalMediaToS3 } from '@/modules/media/server/migrate-s3'
import { createConfiguredS3Storage } from '@/modules/media/server/storage-settings'

loadEnvConfig(process.cwd())

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const localDir = getMediaDirectory()

  const report = await withDatabase(async database => {
    const s3Storage = await createConfiguredS3Storage(database)
    if (!s3Storage) {
      throw new Error('未在数据库检测到已启用的 S3 / Cloudflare R2 存储配置，请先在 /admin/settings/storage 完成配置。')
    }
    return migrateLocalMediaToS3({ database, localDir, s3Storage, dryRun })
  })

  console.log(JSON.stringify({ dryRun, localDir, ...report }, null, 2))

  if (report.conflicts > 0 || report.failed > 0) {
    process.exitCode = 1
  }
}

main()
  .catch(error => {
    console.error('[media:migrate-s3] Failed:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(async () => {
    await closeDatabaseConnections()
  })
