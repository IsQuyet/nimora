import 'server-only'
import { redirect } from 'next/navigation'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import { withAdmin } from '@/modules/auth/server/admin'
import { versionHistoryQuerySchema } from '../history'
import type { WritingStore } from '../writing'
import { createPostStore, getPostMermaidSvgs, type PostStore } from './store'
import { createWritingStore } from './writing-store'

export function withAdminPostStore<T>(operation: (store: PostStore) => Promise<T> | T) {
  return withAdmin(() => withDatabase(database => operation(createPostStore(database))))
}

export function withAdminWritingStore<T>(operation: (store: WritingStore) => Promise<T> | T) {
  return withAdmin(() => withDatabase(database => operation(createWritingStore(database))))
}

export async function getAdminPosts() {
  const result = await withAdminPostStore(store => store.listPosts())
  if (!result.authorized) redirect(routes.login)
  return result.value
}

export async function getAdminPost(id: string) {
  const result = await withAdminPostStore(store => store.getPost(id))
  if (!result.authorized) redirect(routes.login)
  return result.value
}

export async function getAdminPostBundle(id: string) {
  const result = await withAdmin(() =>
    withDatabase(async database => {
      const store = createPostStore(database)
      const post = await store.getPost(id)
      if (!post) return null
      const mermaidSvgs = await getPostMermaidSvgs(database, id)
      return { post, mermaidSvgs }
    }),
  )
  if (!result.authorized) redirect(routes.login)
  return result.value
}

export async function getAdminVersionHistory(id: string, query: unknown = {}) {
  const result = await withAdminPostStore(store => {
    const parsed = versionHistoryQuerySchema.safeParse(query)
    return parsed.success ? store.getVersionHistory(id, parsed.data) : null
  })
  if (!result.authorized) redirect(routes.login)
  return result.value
}
