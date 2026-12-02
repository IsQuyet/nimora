import 'server-only'
import { asc, eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import { mediaAssetSchema } from '../model'
import { mediaAssets } from './schema'
import { createFileMediaStorage, type MediaStorage } from './storage'

export type MediaS3MigrationReport = {
  total: number
  migrated: number
  alreadyInS3: number
  missingLocal: number
  conflicts: number
  failed: number
  errors: Array<{ id: string; message: string }>
}

/**
 * 将本地磁盘目录（如 `.data/media`）中已就绪的媒体文件批量迁移至 S3 / Cloudflare R2：
 * - 本地读取强制通过 `createFileMediaStorage` 校验 SHA-256 完整性；
 * - 目标写入基于 `IfNoneMatch: '*'` 幂等去重，重复执行安全跳过已存在的同哈希对象。
 */
export async function migrateLocalMediaToS3(options: {
  database: AppDatabase
  localDir: string
  s3Storage: MediaStorage
  dryRun?: boolean
}): Promise<MediaS3MigrationReport> {
  const localStorage = createFileMediaStorage(options.localDir)
  const rows = await options.database
    .select()
    .from(mediaAssets)
    .where(eq(mediaAssets.state, 'ready'))
    .orderBy(asc(mediaAssets.createdAt), asc(mediaAssets.id))

  const report: MediaS3MigrationReport = {
    total: rows.length,
    migrated: 0,
    alreadyInS3: 0,
    missingLocal: 0,
    conflicts: 0,
    failed: 0,
    errors: [],
  }

  for (const row of rows) {
    const asset = mediaAssetSchema.parse(row)
    try {
      const localBytes = await localStorage.read(asset)
      if (!localBytes) {
        report.missingLocal += 1
        continue
      }

      if (options.dryRun) {
        const existingRemote = await options.s3Storage.read(asset)
        if (existingRemote) report.alreadyInS3 += 1
        else report.migrated += 1
        continue
      }

      const outcome = await options.s3Storage.put(asset, localBytes)
      if (outcome === 'created') {
        report.migrated += 1
      } else if (outcome === 'existing') {
        report.alreadyInS3 += 1
      } else {
        report.conflicts += 1
        report.errors.push({ id: asset.id, message: 'Remote S3 object hash conflicts with database metadata.' })
      }
    } catch (error) {
      report.failed += 1
      report.errors.push({
        id: asset.id,
        message: error instanceof Error ? error.message : 'Unknown migration error',
      })
    }
  }

  return report
}
