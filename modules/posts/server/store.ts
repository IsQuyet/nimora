import { and, asc, desc, eq, gt, ilike, inArray, lt, ne, or, sql } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import {
  extractMermaidBlocks,
  hashMermaidSource,
  sanitizeMermaidSvg,
  type MermaidSvgMap,
} from '@/modules/markdown/mermaid-static'
import {
  versionHistoryQuerySchema,
  type PostVersionHistory,
  type VersionHistoryQuery,
} from '../history'
import {
  derivePostExcerpt,
  identifiedPostContentSchema,
  postContentSchema,
  postIdSchema,
  postVisibilitySchema,
  samePostContent,
  todayArticleDate,
  type ImportPostSeedInput,
  type PostContentInput,
  type PostMutationResult,
  type PostSummary,
  type PostVersion,
  type PostVisibility,
  type PublicPost,
  type PublicPostSummary,
  type PublishedPostConnection,
  type PublishedPostReadingFooter,
  type ServerPost,
} from '../model'
import { postLinks, postMermaidSvgs, posts, postVersions } from './schema'
import {
  createServerPost,
  getPublicPost,
  getServerPost,
  truncateToVersion,
  updateServerPost,
} from './storage'

export type PostStore = {
  createImportedPostOnce(
    id: string,
    content: PostContentInput,
    visibility?: PostVisibility,
  ): Promise<PostMutationResult<ServerPost>>
  importPost(input: ImportPostSeedInput, visibility?: PostVisibility): Promise<ServerPost>
  getPost(id: string): Promise<ServerPost | null>
  getPublicPost(id: string): Promise<PublicPost | null>
  getPublishedPostReadingFooter(id: string): Promise<PublishedPostReadingFooter>
  getVersion(id: string, versionId: string): Promise<PostVersion | null>
  getVersionHistory(id: string, query?: VersionHistoryQuery): Promise<PostVersionHistory | null>
  listVersions(id: string): Promise<PostVersion[]>
  rollbackVersion(
    id: string,
    targetVersionId: string,
    expectedVersionId: string,
    expectedWriteGeneration: number,
  ): Promise<PostMutationResult<ServerPost>>
  setVisibility(id: string, visibility: PostVisibility): Promise<PostMutationResult<ServerPost>>
  listPosts(): Promise<PostSummary[]>
  listPublicPosts(): Promise<PublicPostSummary[]>
  deletePost(id: string): Promise<boolean>
}

export async function importPublishedPosts(database: AppDatabase, inputs: ImportPostSeedInput[]) {
  return database.transaction(async transaction => {
    let imported = 0
    let skipped = 0
    for (const input of inputs) {
      const id = postIdSchema.parse(input.id)
      const content = postContentSchema.parse(input)
      const [existing] = await transaction
        .select({ id: posts.id })
        .from(posts)
        .where(eq(posts.id, id))
        .for('update')
      if (existing) {
        skipped += 1
        continue
      }
      await createServerPost(transaction, id, content, 'public')
      imported += 1
    }
    return { imported, skipped }
  })
}

export function createPostStore(database: AppDatabase): PostStore {
  async function createImportedPostOnce(
    id: string,
    input: PostContentInput,
    visibility: PostVisibility = 'public',
  ): Promise<PostMutationResult<ServerPost>> {
    postIdSchema.parse(id)
    const content = postContentSchema.parse(input)
    return database.transaction(async (transaction): Promise<PostMutationResult<ServerPost>> => {
      const [existing] = await transaction
        .select({ id: posts.id })
        .from(posts)
        .where(eq(posts.id, id))
        .for('update')
      if (existing) {
        const post = await getServerPost(transaction, id)
        if (!post) return { status: 'conflict' }
        const effectiveIncoming = {
          ...content,
          date: content.date ?? (visibility === 'public' ? post.date : null),
        }
        return samePostContent(post, effectiveIncoming)
          ? { status: 'success', value: post }
          : { status: 'conflict' }
      }
      return {
        status: 'success',
        value: await createServerPost(transaction, id, content, visibility),
      }
    })
  }

  async function importPost(
    input: ImportPostSeedInput,
    visibility: PostVisibility = 'public',
  ): Promise<ServerPost> {
    const content = postContentSchema.parse(input)
    const id = identifiedPostContentSchema.shape.id.parse(input.id)
    return database.transaction(async transaction => {
      await transaction.select({ id: posts.id }).from(posts).where(eq(posts.id, id)).for('update')
      const current = await getServerPost(transaction, id)
      if (!current) {
        return createServerPost(transaction, id, content, visibility)
      }
      const { post } = await updateServerPost(transaction, current, content)
      return post
    })
  }

  async function getVersion(id: string, versionId: string): Promise<PostVersion | null> {
    const [row] = await database
      .select()
      .from(postVersions)
      .where(and(eq(postVersions.postId, id), eq(postVersions.id, versionId)))
      .limit(1)
    return row ?? null
  }

  async function getVersionHistory(
    id: string,
    query: VersionHistoryQuery = versionHistoryQuerySchema.parse({}),
  ): Promise<PostVersionHistory | null> {
    return database.transaction(async transaction => {
      const post = await getServerPost(transaction, id)
      if (!post) return null

      const selectedId = query.versionId ?? post.currentVersionId
      const [selectedVersion] = await transaction
        .select()
        .from(postVersions)
        .where(and(eq(postVersions.postId, id), eq(postVersions.id, selectedId)))
        .limit(1)
      if (!selectedVersion) return null

      let baseVersion: PostVersion | null | undefined
      if (query.baseVersionId !== undefined) {
        const [foundBase] = await transaction
          .select()
          .from(postVersions)
          .where(and(eq(postVersions.postId, id), eq(postVersions.id, query.baseVersionId)))
          .limit(1)
        if (!foundBase) return null
        baseVersion = foundBase
      }

      const versions = await transaction
        .select({
          id: postVersions.id,
          postId: postVersions.postId,
          seq: postVersions.seq,
          title: postVersions.title,
          date: postVersions.date,
          createdAt: postVersions.createdAt,
          charCount: sql<number>`char_length(regexp_replace(${postVersions.body}, '\\s+', '', 'g'))`.mapWith(Number),
        })
        .from(postVersions)
        .where(eq(postVersions.postId, id))
        .orderBy(desc(postVersions.seq))

      return {
        post,
        selectedVersion,
        ...(baseVersion ? { baseVersion } : {}),
        versions,
      }
    })
  }

  async function rollbackVersion(
    id: string,
    targetVersionId: string,
    expectedVersionId: string,
    expectedWriteGeneration: number,
  ): Promise<PostMutationResult<ServerPost>> {
    return database.transaction(async (transaction): Promise<PostMutationResult<ServerPost>> => {
      await transaction.select({ id: posts.id }).from(posts).where(eq(posts.id, id)).for('update')
      const current = await getServerPost(transaction, id)
      if (!current) return { status: 'missing' }
      if (
        current.currentVersionId !== expectedVersionId ||
        current.writeGeneration !== expectedWriteGeneration
      ) {
        return { status: 'conflict' }
      }
      const [target] = await transaction
        .select()
        .from(postVersions)
        .where(and(eq(postVersions.postId, id), eq(postVersions.id, targetVersionId)))
        .limit(1)
      if (!target) return { status: 'missing' }
      return { status: 'success', value: await truncateToVersion(transaction, current, target) }
    })
  }

  async function setVisibility(
    id: string,
    visibility: PostVisibility,
  ): Promise<PostMutationResult<ServerPost>> {
    const parsedId = postIdSchema.parse(id)
    const nextVisibility = postVisibilitySchema.parse(visibility)
    return database.transaction(async (transaction): Promise<PostMutationResult<ServerPost>> => {
      await transaction.select({ id: posts.id }).from(posts).where(eq(posts.id, parsedId)).for('update')
      const current = await getServerPost(transaction, parsedId)
      if (!current) return { status: 'missing' }
      if (current.visibility === nextVisibility) {
        return { status: 'success', value: current }
      }

      const now = new Date().toISOString()
      let effectiveDate = current.date
      if (nextVisibility === 'public' && effectiveDate === null) {
        effectiveDate = todayArticleDate()
        await transaction
          .update(postVersions)
          .set({ date: effectiveDate })
          .where(and(eq(postVersions.postId, parsedId), eq(postVersions.id, current.currentVersionId)))
      }

      await transaction
        .update(posts)
        .set({ visibility: nextVisibility, updatedAt: now })
        .where(eq(posts.id, parsedId))

      return {
        status: 'success',
        value: {
          ...current,
          visibility: nextVisibility,
          date: effectiveDate,
          updatedAt: now,
        },
      }
    })
  }

  async function listPosts(): Promise<PostSummary[]> {
    const rows = await database
      .select({
        id: posts.id,
        visibility: posts.visibility,
        currentVersionId: postVersions.id,
        updatedAt: posts.updatedAt,
        title: postVersions.title,
        date: postVersions.date,
        body: postVersions.body,
        category: postVersions.category,
        tags: postVersions.tags,
        coverImage: postVersions.coverImage,
        versionCount: sql<number>`(select count(*) from ${postVersions} pv where pv.post_id = ${posts.id})`.mapWith(Number),
      })
      .from(posts)
      .innerJoin(postVersions, eq(postVersions.id, posts.currentVersionId))
      .orderBy(desc(posts.updatedAt), asc(posts.id))

    return rows.map(row => ({
      id: row.id,
      title: row.title,
      excerpt: derivePostExcerpt(row.body),
      date: row.date,
      category: row.category,
      tags: row.tags,
      coverImage: row.coverImage,
      visibility: row.visibility,
      currentVersionId: row.currentVersionId,
      versionCount: row.versionCount,
      updatedAt: row.updatedAt,
    }))
  }

  async function listPublicPosts(): Promise<PublicPostSummary[]> {
    const effectiveDate = sql<string>`coalesce(${postVersions.date}, substring(${posts.createdAt} from 1 for 10))`
    const rows = await database
      .select({
        id: posts.id,
        title: postVersions.title,
        body: postVersions.body,
        category: postVersions.category,
        tags: postVersions.tags,
        coverImage: postVersions.coverImage,
        date: effectiveDate,
      })
      .from(posts)
      .innerJoin(postVersions, eq(postVersions.id, posts.currentVersionId))
      .where(eq(posts.visibility, 'public'))
      .orderBy(desc(effectiveDate), desc(posts.createdAt), asc(posts.id))

    return rows.map(row => ({
      id: row.id,
      title: row.title,
      excerpt: derivePostExcerpt(row.body),
      date: row.date,
      category: row.category,
      tags: row.tags,
      coverImage: row.coverImage,
    }))
  }

  async function getPublishedPostReadingFooter(id: string): Promise<PublishedPostReadingFooter> {
    const parsed = postIdSchema.safeParse(id)
    if (!parsed.success) {
      return { connections: [], newer: null, older: null }
    }
    const postId = parsed.data
    const effectiveDate = sql<string>`coalesce(${postVersions.date}, substring(${posts.createdAt} from 1 for 10))`

    const [current] = await database
      .select({
        date: effectiveDate,
        createdAt: posts.createdAt,
      })
      .from(posts)
      .innerJoin(postVersions, eq(postVersions.id, posts.currentVersionId))
      .where(and(eq(posts.id, postId), eq(posts.visibility, 'public')))
      .limit(1)

    if (!current) {
      return { connections: [], newer: null, older: null }
    }

    const outgoingRows = await database
      .select({
        id: posts.id,
        title: postVersions.title,
        date: effectiveDate,
      })
      .from(postLinks)
      .innerJoin(posts, and(eq(posts.id, postLinks.targetPostId), eq(posts.visibility, 'public')))
      .innerJoin(postVersions, eq(postVersions.id, posts.currentVersionId))
      .where(and(eq(postLinks.postId, postId), ne(postLinks.targetPostId, postId)))
      .orderBy(asc(postLinks.position))

    const incomingRows = await database
      .select({
        id: posts.id,
        title: postVersions.title,
        date: effectiveDate,
      })
      .from(postLinks)
      .innerJoin(posts, and(eq(posts.id, postLinks.postId), eq(posts.visibility, 'public')))
      .innerJoin(postVersions, eq(postVersions.id, posts.currentVersionId))
      .where(and(eq(postLinks.targetPostId, postId), ne(postLinks.postId, postId)))
      .orderBy(desc(effectiveDate), desc(posts.createdAt), asc(posts.id))

    const incomingIdSet = new Set(incomingRows.map(row => row.id))
    const outgoingIdSet = new Set(outgoingRows.map(row => row.id))

    const mutual: PublishedPostConnection[] = []
    const outgoing: PublishedPostConnection[] = []
    for (const row of outgoingRows) {
      if (incomingIdSet.has(row.id)) {
        mutual.push({ ...row, relation: 'mutual' })
      } else {
        outgoing.push({ ...row, relation: 'outgoing' })
      }
    }
    const incoming: PublishedPostConnection[] = incomingRows
      .filter(row => !outgoingIdSet.has(row.id))
      .map(row => ({ ...row, relation: 'incoming' }))

    const [newer] = await database
      .select({
        id: posts.id,
        title: postVersions.title,
        date: effectiveDate,
      })
      .from(posts)
      .innerJoin(postVersions, eq(postVersions.id, posts.currentVersionId))
      .where(
        and(
          eq(posts.visibility, 'public'),
          or(
            gt(effectiveDate, current.date),
            and(eq(effectiveDate, current.date), gt(posts.createdAt, current.createdAt)),
            and(
              eq(effectiveDate, current.date),
              eq(posts.createdAt, current.createdAt),
              lt(posts.id, postId),
            ),
          ),
        ),
      )
      .orderBy(asc(effectiveDate), asc(posts.createdAt), desc(posts.id))
      .limit(1)

    const [older] = await database
      .select({
        id: posts.id,
        title: postVersions.title,
        date: effectiveDate,
      })
      .from(posts)
      .innerJoin(postVersions, eq(postVersions.id, posts.currentVersionId))
      .where(
        and(
          eq(posts.visibility, 'public'),
          or(
            lt(effectiveDate, current.date),
            and(eq(effectiveDate, current.date), lt(posts.createdAt, current.createdAt)),
            and(
              eq(effectiveDate, current.date),
              eq(posts.createdAt, current.createdAt),
              gt(posts.id, postId),
            ),
          ),
        ),
      )
      .orderBy(desc(effectiveDate), desc(posts.createdAt), asc(posts.id))
      .limit(1)

    return {
      connections: [...mutual, ...outgoing, ...incoming],
      newer: newer ?? null,
      older: older ?? null,
    }
  }

  async function deletePost(id: string): Promise<boolean> {
    const parsedId = postIdSchema.parse(id)
    return database.transaction(async transaction => {
      const deleted = await transaction
        .delete(posts)
        .where(eq(posts.id, parsedId))
        .returning({ id: posts.id })
      return deleted.length > 0
    })
  }

  return {
    createImportedPostOnce,
    importPost,
    getPost: id => getServerPost(database, id),
    getPublicPost: id => getPublicPost(database, id),
    getPublishedPostReadingFooter,
    getVersion,
    getVersionHistory,
    listVersions: id =>
      database
        .select()
        .from(postVersions)
        .where(eq(postVersions.postId, id))
        .orderBy(desc(postVersions.seq)),
    rollbackVersion,
    setVisibility,
    listPosts,
    listPublicPosts,
    deletePost,
  }
}

export type PublishedPostSearchDocument = {
  id: string
  title: string
  category: string
  tags: string[]
  body: string
  date: string
}

function escapeSqlLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&')
}

export async function listPublishedPostDocuments(
  database: Pick<AppDatabase, 'select'>,
  options: { terms?: string[]; limit?: number } = {},
): Promise<PublishedPostSearchDocument[]> {
  const effectiveDate = sql<string>`coalesce(${postVersions.date}, substring(${posts.createdAt} from 1 for 10))`
  const terms = (options.terms ?? []).filter(Boolean).slice(0, 8)
  const limit = Math.min(Math.max(options.limit ?? 500, 1), 1000)

  const termPatterns = terms.map(term => `%${escapeSqlLikePattern(term)}%`)
  const termPredicates = termPatterns.map(pattern =>
    or(
      ilike(postVersions.title, pattern),
      ilike(postVersions.body, pattern),
      ilike(postVersions.category, pattern),
      sql`array_to_string(${postVersions.tags}, ' ') ilike ${pattern} escape '\\'`,
    ),
  )

  const query = database
    .select({
      id: posts.id,
      title: postVersions.title,
      category: postVersions.category,
      tags: postVersions.tags,
      body: postVersions.body,
      date: effectiveDate,
    })
    .from(posts)
    .innerJoin(postVersions, eq(postVersions.id, posts.currentVersionId))

  if (termPredicates.length === 0) {
    return query
      .where(eq(posts.visibility, 'public'))
      .orderBy(desc(effectiveDate), desc(posts.createdAt), asc(posts.id))
      .limit(limit)
  }

  const scoreTerms = termPatterns.map(
    pattern =>
      sql<number>`(
        case when ${postVersions.title} ilike ${pattern} escape '\\' then 100 else 0 end +
        case when ${postVersions.category} ilike ${pattern} escape '\\' or array_to_string(${postVersions.tags}, ' ') ilike ${pattern} escape '\\' then 40 else 0 end +
        case when ${postVersions.body} ilike ${pattern} escape '\\' then 5 else 0 end
      )`,
  )
  const relevanceScore = sql<number>`(${sql.join(scoreTerms, sql` + `)})`

  return query
    .where(and(eq(posts.visibility, 'public'), ...termPredicates))
    .orderBy(desc(relevanceScore), desc(effectiveDate), desc(posts.createdAt), asc(posts.id))
    .limit(limit)
}

export async function getPostMermaidSvgs(
  database: Pick<AppDatabase, 'select'>,
  postId: string,
): Promise<MermaidSvgMap> {
  const parsed = postIdSchema.safeParse(postId)
  if (!parsed.success) return {}

  const rows = await database
    .select({
      sourceHash: postMermaidSvgs.sourceHash,
      lightSvg: postMermaidSvgs.lightSvg,
      darkSvg: postMermaidSvgs.darkSvg,
    })
    .from(postMermaidSvgs)
    .where(eq(postMermaidSvgs.postId, parsed.data))

  const result: MermaidSvgMap = {}
  for (const row of rows) {
    const light = sanitizeMermaidSvg(row.lightSvg)
    const dark = sanitizeMermaidSvg(row.darkSvg)
    if (light && dark) {
      result[row.sourceHash] = { light, dark }
    }
  }
  return result
}

const MERMAID_HASH_PATTERN = /^[0-9a-f]{32}$/
const MAX_MERMAID_DIAGRAMS_PER_POST = 40

export async function savePostMermaidSvgs(
  database: AppDatabase,
  postId: string,
  svgs: MermaidSvgMap,
): Promise<number> {
  const parsedId = postIdSchema.parse(postId)
  const sanitizedEntries: Array<{ sourceHash: string; lightSvg: string; darkSvg: string }> = []

  for (const [sourceHash, pair] of Object.entries(svgs)) {
    if (sanitizedEntries.length >= MAX_MERMAID_DIAGRAMS_PER_POST) break
    if (!MERMAID_HASH_PATTERN.test(sourceHash)) continue
    const lightSvg = sanitizeMermaidSvg(pair?.light ?? '')
    const darkSvg = sanitizeMermaidSvg(pair?.dark ?? '')
    if (lightSvg && darkSvg) {
      sanitizedEntries.push({ sourceHash, lightSvg, darkSvg })
    }
  }

  return database.transaction(async tx => {
    const current = await getServerPost(tx, parsedId)
    if (!current) return 0

    const keepHashes = new Set<string>(sanitizedEntries.map(entry => entry.sourceHash))
    for (const block of extractMermaidBlocks(current.body)) {
      keepHashes.add(hashMermaidSource(block))
    }

    const existingRows = await tx
      .select({ sourceHash: postMermaidSvgs.sourceHash })
      .from(postMermaidSvgs)
      .where(eq(postMermaidSvgs.postId, parsedId))

    const obsoleteHashes = existingRows
      .map(row => row.sourceHash)
      .filter(hash => !keepHashes.has(hash))

    if (obsoleteHashes.length > 0) {
      await tx
        .delete(postMermaidSvgs)
        .where(and(eq(postMermaidSvgs.postId, parsedId), inArray(postMermaidSvgs.sourceHash, obsoleteHashes)))
    }

    if (sanitizedEntries.length === 0) return 0

    const now = new Date().toISOString()
    for (const entry of sanitizedEntries) {
      await tx
        .insert(postMermaidSvgs)
        .values({
          postId: parsedId,
          sourceHash: entry.sourceHash,
          lightSvg: entry.lightSvg,
          darkSvg: entry.darkSvg,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: [postMermaidSvgs.postId, postMermaidSvgs.sourceHash],
          set: {
            lightSvg: entry.lightSvg,
            darkSvg: entry.darkSvg,
            updatedAt: now,
          },
        })
    }
    return sanitizedEntries.length
  })
}
