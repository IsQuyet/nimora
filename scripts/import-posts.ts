import { loadEnvConfig } from '@next/env'
import { closeDatabaseConnections, withDatabase } from '../lib/server/database'
import { readBlogMarkdownDirectory } from '../modules/posts/server/directory-import'
import { importPublishedPosts } from '../modules/posts/server/store'

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production')

const posts = readBlogMarkdownDirectory()

withDatabase(database => importPublishedPosts(database, posts))
  .then(({ imported, skipped }) => {
    console.log(`[posts:import] Completed (imported=${imported}, skipped=${skipped})`)
  })
  .catch(error => {
    console.error('[posts:import] Failed to import posts:', error)
    process.exitCode = 1
  })
  .finally(() => closeDatabaseConnections())
