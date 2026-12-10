import 'server-only'
import { cache } from 'react'
import { connection } from 'next/server'
import { withDatabase } from '@/lib/server/database'
import { isDatabaseConfigured } from '@/lib/server/platform'
import { createPostStore, getPostMermaidSvgs } from './store'

export const getBlogPost = cache(async (id: string) => {
  // 先等待进入真实请求生命周期，避免构建预渲染期间访问数据库。
  await connection()
  if (!isDatabaseConfigured()) return null
  return withDatabase(database => createPostStore(database).getPublishedPost(id))
})

export const getBlogPostMermaidSvgs = cache(async (id: string) => {
  await connection()
  if (!isDatabaseConfigured()) return {}
  return withDatabase(database => getPostMermaidSvgs(database, id))
})

export const getBlogPosts = cache(async () => {
  await connection()
  if (!isDatabaseConfigured()) return []
  return withDatabase(database => createPostStore(database).listPublishedPosts())
})

export const getBlogPostReadingFooter = cache(async (id: string) => {
  await connection()
  if (!isDatabaseConfigured()) return { connections: [], newer: null, older: null }
  return withDatabase(database => createPostStore(database).getPublishedPostReadingFooter(id))
})
