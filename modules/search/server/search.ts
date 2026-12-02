import type { AppDatabase } from '@/lib/server/database'
import { createGalleryStore } from '@/modules/gallery/server/store'
import { listPublishedPostDocuments } from '@/modules/posts/server/store'
import { executeSiteSearch, parseSearchTerms } from '../engine'
import { searchQuerySchema, type SearchResponse } from '../model'

export type SearchQueryInput = {
  q?: string | null
  scope?: string | null
  limit?: number | string | null
}

/** 对数据库中的公开文章与公开画廊作品执行站内检索。 */
export async function searchSiteDatabase(database: AppDatabase, input: SearchQueryInput): Promise<SearchResponse> {
  const parsed = searchQuerySchema.parse({
    q: input.q ?? '',
    scope: input.scope ?? 'all',
    limit: input.limit ?? undefined,
  })

  const terms = parseSearchTerms(parsed.q)
  if (terms.length === 0) {
    return {
      query: '',
      scope: parsed.scope,
      terms: [],
      total: 0,
      counts: { all: 0, posts: 0, gallery: 0 },
      hits: [],
    }
  }

  // 顺序读取以兼容 PGlite 单连接约束，同时通过 SQL 词条过滤下推减少正文加载量
  const posts = await listPublishedPostDocuments(database, { terms })
  const gallery = await createGalleryStore(database).listPublished()

  return executeSiteSearch({
    query: parsed.q,
    scope: parsed.scope,
    limit: parsed.limit,
    posts,
    gallery,
  })
}
