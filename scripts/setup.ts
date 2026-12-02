import { loadEnvConfig } from '@next/env'
import { describeDatabaseTarget, getDatabaseTarget } from '../lib/server/data-paths'
import { initializeDatabase, withDatabase, withSetupAdvisoryLock } from '../lib/server/database'
import { isDatabaseConfigured, resolvePlatformEnvironment } from '../lib/server/platform'
import { initializeAuthSecret } from '../modules/auth/server/secret'
import { bootstrapDatabaseSeed } from '../modules/site/server/bootstrap-seed'

const production = process.argv.includes('--production') || process.env.NODE_ENV === 'production'
loadEnvConfig(process.cwd(), !production)

async function setup() {
  const platform = resolvePlatformEnvironment()
  if (!isDatabaseConfigured()) {
    console.log(
      `[setup] Skipped database initialization (mode=${platform.deployMode}, provider=${platform.providerLabel}, reason=DATABASE_URL_unset)`,
    )
    return
  }

  const target = getDatabaseTarget()
  const seed = await withSetupAdvisoryLock(target, async () => {
    await initializeDatabase(target)
    initializeAuthSecret()
    return withDatabase(database => bootstrapDatabaseSeed(database), target)
  })

  console.log(
    `[setup] Database ready (mode=${platform.deployMode}, provider=${platform.providerLabel}, target=${describeDatabaseTarget(target, { verbose: !production })})`,
  )
  if (seed.coreSeeded || seed.gallerySeeded) {
    console.log(`[setup] Seeded initial content (posts=${seed.importedPosts}, gallery=${seed.importedGallery})`)
  }
}

setup().catch(error => {
  console.error('[setup] Database initialization failed:', error)
  process.exitCode = 1
})
