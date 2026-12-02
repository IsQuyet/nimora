import { loadEnvConfig } from '@next/env'
import { closeDatabaseConnections, withDatabase } from '@/lib/server/database'
import { reencryptAllStoredSecrets } from '@/modules/agent/server/reencrypt'

loadEnvConfig(process.cwd())

async function main() {
  const force = process.argv.includes('--force')
  const result = await withDatabase(database => reencryptAllStoredSecrets(database, { force }))

  console.log(
    JSON.stringify(
      {
        total: result.total,
        reencrypted: result.reencrypted,
        skipped: result.skipped,
        failed: result.failed,
        primaryKeyId: result.summary.primaryKeyId,
        remainingLegacySecrets: result.summary.legacySecrets,
        failures: result.failures,
      },
      null,
      2,
    ),
  )

  if (result.failed > 0) {
    process.exitCode = 1
  }
}

main()
  .catch(error => {
    console.error('[db:reencrypt] Failed:', error instanceof Error ? error.message : error)
    process.exitCode = 1
  })
  .finally(async () => {
    await closeDatabaseConnections()
  })
