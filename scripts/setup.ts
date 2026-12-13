import { loadEnvConfig } from '@next/env'
import { describeDatabaseTarget, getDatabaseTarget, isPostgresUrl } from '../lib/server/data-paths'
import { initializeDatabase, withDatabase, withSetupAdvisoryLock } from '../lib/server/database'
import { isDatabaseConfigured, resolvePlatformEnvironment } from '../lib/server/platform'
import { getFallbackAuthSecrets, initializeAuthSecret } from '../modules/auth/server/master-secret'
import { bootstrapDatabaseSeed } from '../modules/system/server/bootstrap-seed'
import { reencryptAllStoredSecrets } from '../modules/system/server/reencrypt'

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
  const fallbackSecrets = getFallbackAuthSecrets()
  const { seed, reencryptedCount } = await withSetupAdvisoryLock(target, async () => {
    await initializeDatabase(target)
    initializeAuthSecret()
    return withDatabase(async database => {
      let rotated = 0
      if (fallbackSecrets.length > 0) {
        const result = await reencryptAllStoredSecrets(database, { fallbackMasterSecrets: fallbackSecrets })
        if (result.failed > 0) {
          throw new Error(
            `Failed to re-encrypt ${result.failed} stored credential(s); check AUTH_SECRET_PREVIOUS.`,
          )
        }
        rotated = result.reencrypted
      }
      const seeded = await bootstrapDatabaseSeed(database)
      return { seed: seeded, reencryptedCount: rotated }
    }, target)
  })

  console.log(
    `[setup] Database ready (mode=${platform.deployMode}, provider=${platform.providerLabel}, target=${describeDatabaseTarget(target, { verbose: !production })})`,
  )
  if (reencryptedCount > 0) {
    console.log(`[setup] Re-encrypted ${reencryptedCount} stored secret(s) with current AUTH_SECRET`)
  }
  if (seed.coreSeeded || seed.gallerySeeded) {
    console.log(`[setup] Seeded initial content (posts=${seed.importedPosts}, gallery=${seed.importedGallery})`)
  }
}

setup().catch(error => {
  console.error('[setup] Database initialization failed:', error)
  const target = getDatabaseTarget()
  if (!isPostgresUrl(target)) {
    console.error(
      `[setup] Local PGlite data may have been interrupted during a previous shutdown. Inspect or remove "${target}" and re-run setup.`,
    )
  }
  process.exitCode = 1
})
