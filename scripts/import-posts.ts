import { loadEnvConfig } from '@next/env'
import { closeDatabaseConnections, withDatabase } from '../lib/server/database'
import { readBlogMarkdownDirectory } from '../modules/posts/server/directory-import'
import { importPublishedPosts } from '../modules/posts/server/store'

loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production')

const posts = readBlogMarkdownDirectory()

withDatabase(database => importPublishedPosts(database, posts))
  .then(({ imported, skipped }) => {
    console.log(`文章导入完成：新增 ${imported} 篇，跳过已有 ${skipped} 篇。`)
  })
  .catch(error => {
    console.error('文章导入失败。', error)
    process.exitCode = 1
  })
  .finally(() => closeDatabaseConnections())
