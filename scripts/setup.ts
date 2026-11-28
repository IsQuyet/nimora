import { loadEnvConfig } from '@next/env'
import { describeDatabaseTarget, getDatabaseTarget } from '../lib/server/data-paths'
import { initializeDatabase, withDatabase } from '../lib/server/database'
import { isDatabaseConfigured, resolvePlatformEnvironment } from '../lib/server/platform'
import { initializeAuthSecret } from '../modules/auth/server/secret'
import { bootstrapDatabaseSeed } from '../modules/site/server/bootstrap-seed'

const production = process.argv.includes('--production') || process.env.NODE_ENV === 'production'
loadEnvConfig(process.cwd(), !production)

async function setup() {
  const platform = resolvePlatformEnvironment()
  if (!isDatabaseConfigured()) {
    console.log(
      `检测到 ${platform.deployMode}（${platform.providerLabel}）环境尚未配置 DATABASE_URL，已跳过数据库建表与示例数据初始化；配置后请触发重新部署。`,
    )
    return
  }

  const target = getDatabaseTarget()
  await initializeDatabase(target)
  initializeAuthSecret()
  const seed = await withDatabase(database => bootstrapDatabaseSeed(database), target)

  console.log(`数据库已初始化（${platform.deployMode} / ${platform.providerLabel}）：${describeDatabaseTarget(target)}`)
  if (seed.coreSeeded || seed.gallerySeeded) {
    console.log(`已写入初始示例数据：文章 ${seed.importedPosts} 篇，画廊 ${seed.importedGallery} 张。`)
  }
}

setup().catch(error => {
  console.error('初始化失败。', error)
  process.exitCode = 1
})
