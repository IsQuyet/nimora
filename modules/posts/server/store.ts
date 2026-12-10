import { and, asc, count, desc, eq, gt, ilike, inArray, lt, ne, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import type { AppDatabase } from '@/lib/server/database'
import {
  extractMermaidBlocks,
  hashMermaidSource,
  sanitizeMermaidSvg,
  type MermaidSvgMap,
} from '@/modules/markdown/mermaid-static'
import { revisionHistoryQuerySchema, REVISION_PAGE_SIZE, type PostRevisionHistory, type RevisionHistoryQuery } from '../history'
import { identifiedPostContentSchema, postContentFields, postContentSchema, postIdSchema, postStatusSchema, samePostContent } from '../model'
import type {
  DraftPost,
  ImportPostSeedInput,
  PostMutationResult,
  PostContentInput,
  PostPublication,
  PostRevision,
  PublishedPost,
  PublishedPostConnection,
  PublishedPostReadingFooter,
  PublishedPostSummary,
  PostSummary,
} from '../model'
import {
  postDrafts,
  postMermaidSvgs,
  postPublicationLinks,
  postPublications,
  postPublished,
  postRevisions,
  posts,
  postWriteReceipts,
} from './schema'
import { getDraft, getPublishedPost, insertDraft, updateDraft, writePublication } from './storage'

export type PostStore = {
  createImportedDraftOnce(id: string, content: PostContentInput): Promise<PostMutationResult<DraftPost>>
  restoreRevision(id: string, revisionId: number, expectedRevisionId: number): Promise<PostMutationResult<DraftPost>>
  importDraft(input: ImportPostSeedInput): Promise<DraftPost>
  getDraft(id: string): Promise<DraftPost | null>
  getPublishedPost(id: string): Promise<PublishedPost | null>
  getPublishedPostReadingFooter(id: string): Promise<PublishedPostReadingFooter>
  getRevision(id: string, revisionId: number): Promise<PostRevision | null>
  getRevisionHistory(id: string, query?: RevisionHistoryQuery): Promise<PostRevisionHistory | null>
  listRevisions(id: string): Promise<PostRevision[]>
  listPublications(id: string): Promise<PostPublication[]>
  listPosts(): Promise<PostSummary[]>
  listPublishedPosts(): Promise<PublishedPostSummary[]>
  unpublishPost(id: string): Promise<'unpublished' | 'not_published' | 'missing'>
  deletePost(id: string): Promise<boolean>
}

export async function importPublishedPosts(database: AppDatabase, inputs: ImportPostSeedInput[]) {
  return database.transaction(async transaction => {
    let imported = 0
    let skipped = 0
    for (const input of inputs) {
      const id = postIdSchema.parse(input.id)
      const content = postContentSchema.parse(input)
      const [existing] = await transaction.select({ id: posts.id }).from(posts).where(eq(posts.id, id)).for('update')
      if (existing) {
        skipped += 1
        continue
      }
      const draft = await insertDraft(transaction, id, content, 'import')
      await writePublication(transaction, draft)
      imported += 1
    }
    return { imported, skipped }
  })
}

export function createPostStore(database: AppDatabase): PostStore {
  async function createImportedDraftOnce(id: string, input: PostContentInput): Promise<PostMutationResult<DraftPost>> {
    postIdSchema.parse(id)
    const content = postContentSchema.parse(input)
    return database.transaction(async (transaction): Promise<PostMutationResult<DraftPost>> => {
      const [existing] = await transaction.select({ id: posts.id }).from(posts).where(eq(posts.id, id)).for('update')
      if (existing) {
        const draft = await getDraft(transaction, id)
        return draft && samePostContent(draft, content)
          ? { status: 'success', value: draft }
          : { status: 'conflict' }
      }
      return { status: 'success', value: await insertDraft(transaction, id, content, 'import') }
    })
  }

  async function getRevision(id: string, revisionId: number) {
    const [row] = await database.select().from(postRevisions).where(and(
      eq(postRevisions.postId, id), eq(postRevisions.id, revisionId),
    )).limit(1)
    return row ?? null
  }

  async function restoreRevision(id: string, revisionId: number, expectedRevisionId: number): Promise<PostMutationResult<DraftPost>> {
    return database.transaction(async (transaction): Promise<PostMutationResult<DraftPost>> => {
      await transaction.select({ id: posts.id }).from(posts).where(eq(posts.id, id)).for('update')
      const draft = await getDraft(transaction, id)
      if (!draft) return { status: 'missing' }
      if (draft.revisionId !== expectedRevisionId) return { status: 'conflict' }
      const [revision] = await transaction.select().from(postRevisions).where(and(
        eq(postRevisions.postId, id), eq(postRevisions.id, revisionId),
      )).limit(1)
      if (!revision) return { status: 'missing' }
      return { status: 'success', value: await updateDraft(transaction, draft, revision, 'restore', revision.id) }
    })
  }

  async function importDraft(input: ImportPostSeedInput) {
    const content = postContentSchema.parse(input)
    const id = identifiedPostContentSchema.shape.id.parse(input.id)
    return database.transaction(async transaction => {
      const [post] = await transaction.select().from(posts).where(eq(posts.id, id)).for('update')
      if (!post) return insertDraft(transaction, id, content, 'import')
      const draft = await getDraft(transaction, id)
      if (!draft) throw new Error('文章身份缺少草稿修订。')
      return updateDraft(transaction, draft, content, 'import')
    })
  }

  async function getRevisionHistory(id: string, query: RevisionHistoryQuery = revisionHistoryQuerySchema.parse({})): Promise<PostRevisionHistory | null> {
    return database.transaction(async transaction => {
      const draft = await getDraft(transaction, id)
      if (!draft) return null
      const [total] = await transaction.select({ value: count() }).from(postRevisions)
        .where(eq(postRevisions.postId, id))
      if (!total) throw new Error('无法读取文章修订数量。')
      const pageCount = Math.ceil(total.value / REVISION_PAGE_SIZE)
      if (!Number.isSafeInteger(query.page) || query.page < 1 || query.page > pageCount) return null
      const [selectedRevision] = await transaction.select().from(postRevisions).where(and(
        eq(postRevisions.postId, id), eq(postRevisions.id, query.revisionId ?? draft.revisionId),
      )).limit(1)
      if (!selectedRevision) return null
      let baseRevision: PostRevision | null | undefined
      if (query.baseRevisionId !== undefined) {
        const [foundBase] = await transaction.select().from(postRevisions).where(and(
          eq(postRevisions.postId, id), eq(postRevisions.id, query.baseRevisionId),
        )).limit(1)
        if (!foundBase) return null
        baseRevision = foundBase
      }
      const revisions = await transaction.select({
        id: postRevisions.id,
        postId: postRevisions.postId,
        title: postRevisions.title,
        createdAt: postRevisions.createdAt,
        source: postRevisions.source,
        restoredFromRevisionId: postRevisions.restoredFromRevisionId,
        charCount: sql<number>`char_length(regexp_replace(${postRevisions.body}, '\\s+', '', 'g'))`.mapWith(Number),
      }).from(postRevisions).where(eq(postRevisions.postId, id))
        .orderBy(desc(postRevisions.createdAt), desc(postRevisions.id))
        .limit(REVISION_PAGE_SIZE).offset((query.page - 1) * REVISION_PAGE_SIZE)
      return {
        draft,
        published: await getPublishedPost(transaction, id),
        selectedRevision,
        ...(baseRevision ? { baseRevision } : {}),
        revisions,
        page: query.page,
        pageCount,
        revisionCount: total.value,
      }
    })
  }

  async function listPosts() {
    const draft = alias(postRevisions, 'draft')
    const published = alias(postRevisions, 'published')
    return database.select({
      id: posts.id,
      title: draft.title,
      description: draft.description,
      category: draft.category,
      tags: draft.tags,
      coverImage: draft.coverImage,
      updatedAt: draft.createdAt,
      status: sql<PostSummary['status']>`case
        when ${postPublished.publicationId} is null then ${postStatusSchema.enum.draft}
        when ${and(...postContentFields.map(field => sql`${draft[field]} is not distinct from ${published[field]}`))} then ${postStatusSchema.enum.published}
        else ${postStatusSchema.enum.modified}
      end`,
    }).from(posts).innerJoin(postDrafts, eq(postDrafts.postId, posts.id))
      .innerJoin(draft, eq(draft.id, postDrafts.revisionId))
      .leftJoin(postPublished, eq(postPublished.postId, posts.id))
      .leftJoin(postPublications, eq(postPublications.id, postPublished.publicationId))
      .leftJoin(published, eq(published.id, postPublications.revisionId))
      .orderBy(desc(draft.createdAt), asc(posts.id))
  }

  async function listPublishedPosts() {
    const effectivePublishedAt = sql<string>`coalesce(${postRevisions.customPublishedAt}, ${postPublications.publishedAt})`
    return database.select({
      id: posts.id,
      title: postRevisions.title,
      description: postRevisions.description,
      category: postRevisions.category,
      tags: postRevisions.tags,
      coverImage: postRevisions.coverImage,
      publishedAt: effectivePublishedAt,
    }).from(posts).innerJoin(postPublished, eq(postPublished.postId, posts.id))
      .innerJoin(postPublications, eq(postPublications.id, postPublished.publicationId))
      .innerJoin(postRevisions, eq(postRevisions.id, postPublications.revisionId))
      .orderBy(desc(effectivePublishedAt), asc(posts.id))
  }

  async function getPublishedPostReadingFooter(id: string): Promise<PublishedPostReadingFooter> {
    const parsed = postIdSchema.safeParse(id)
    if (!parsed.success) {
      return { connections: [], newer: null, older: null }
    }
    const postId = parsed.data
    const effectivePublishedAt = sql<string>`coalesce(${postRevisions.customPublishedAt}, ${postPublications.publishedAt})`

    const [current] = await database
      .select({
        publicationId: postPublished.publicationId,
        publishedAt: effectivePublishedAt,
      })
      .from(postPublished)
      .innerJoin(postPublications, eq(postPublications.id, postPublished.publicationId))
      .innerJoin(postRevisions, eq(postRevisions.id, postPublications.revisionId))
      .where(eq(postPublished.postId, postId))
      .limit(1)

    if (!current) {
      return { connections: [], newer: null, older: null }
    }

    // 顺序查询以兼容嵌入式 PGlite 单连接；所有查询均严格 INNER JOIN post_published 隔离草稿与已撤稿文章。
    const outgoingRows = await database
      .select({
        id: postPublished.postId,
        title: postRevisions.title,
        publishedAt: effectivePublishedAt,
      })
      .from(postPublicationLinks)
      .innerJoin(postPublished, eq(postPublished.postId, postPublicationLinks.targetPostId))
      .innerJoin(postPublications, eq(postPublications.id, postPublished.publicationId))
      .innerJoin(postRevisions, eq(postRevisions.id, postPublications.revisionId))
      .where(and(
        eq(postPublicationLinks.postId, postId),
        eq(postPublicationLinks.publicationId, current.publicationId),
        ne(postPublicationLinks.targetPostId, postId),
      ))
      .orderBy(asc(postPublicationLinks.position))

    const incomingRows = await database
      .select({
        id: postPublished.postId,
        title: postRevisions.title,
        publishedAt: effectivePublishedAt,
      })
      .from(postPublicationLinks)
      .innerJoin(postPublished, and(
        eq(postPublished.postId, postPublicationLinks.postId),
        eq(postPublished.publicationId, postPublicationLinks.publicationId),
      ))
      .innerJoin(postPublications, eq(postPublications.id, postPublished.publicationId))
      .innerJoin(postRevisions, eq(postRevisions.id, postPublications.revisionId))
      .where(and(
        eq(postPublicationLinks.targetPostId, postId),
        ne(postPublicationLinks.postId, postId),
      ))
      .orderBy(desc(effectivePublishedAt), asc(postPublished.postId))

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
        id: postPublished.postId,
        title: postRevisions.title,
        publishedAt: effectivePublishedAt,
      })
      .from(postPublished)
      .innerJoin(postPublications, eq(postPublications.id, postPublished.publicationId))
      .innerJoin(postRevisions, eq(postRevisions.id, postPublications.revisionId))
      .where(or(
        gt(effectivePublishedAt, current.publishedAt),
        and(eq(effectivePublishedAt, current.publishedAt), lt(postPublished.postId, postId)),
      ))
      .orderBy(asc(effectivePublishedAt), desc(postPublished.postId))
      .limit(1)

    const [older] = await database
      .select({
        id: postPublished.postId,
        title: postRevisions.title,
        publishedAt: effectivePublishedAt,
      })
      .from(postPublished)
      .innerJoin(postPublications, eq(postPublications.id, postPublished.publicationId))
      .innerJoin(postRevisions, eq(postRevisions.id, postPublications.revisionId))
      .where(or(
        lt(effectivePublishedAt, current.publishedAt),
        and(eq(effectivePublishedAt, current.publishedAt), gt(postPublished.postId, postId)),
      ))
      .orderBy(desc(effectivePublishedAt), asc(postPublished.postId))
      .limit(1)

    return {
      connections: [...mutual, ...outgoing, ...incoming],
      newer: newer ?? null,
      older: older ?? null,
    }
  }

  async function unpublishPost(id: string): Promise<'unpublished' | 'not_published' | 'missing'> {
    const parsedId = postIdSchema.parse(id)
    return database.transaction(async transaction => {
      const [existing] = await transaction
        .select({ id: posts.id })
        .from(posts)
        .where(eq(posts.id, parsedId))
        .for('update')
      if (!existing) return 'missing'

      const deleted = await transaction
        .delete(postPublished)
        .where(eq(postPublished.postId, parsedId))
        .returning({ postId: postPublished.postId })
      return deleted.length > 0 ? 'unpublished' : 'not_published'
    })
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
    createImportedDraftOnce,
    restoreRevision,
    importDraft,
    getDraft: id => getDraft(database, id),
    getPublishedPost: id => getPublishedPost(database, id),
    getPublishedPostReadingFooter,
    getRevision,
    getRevisionHistory,
    listRevisions: id => database.select().from(postRevisions).where(eq(postRevisions.postId, id))
      .orderBy(desc(postRevisions.createdAt), desc(postRevisions.id)),
    listPublications: id => database.select().from(postPublications).where(eq(postPublications.postId, id))
      .orderBy(desc(postPublications.id)),
    listPosts,
    listPublishedPosts,
    unpublishPost,
    deletePost,
  }
}

export type PublishedPostSearchDocument = {
  id: string
  title: string
  description: string
  category: string
  tags: string[]
  body: string
  publishedAt: string
}

function escapeSqlLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&')
}

/**
 * 查询匹配检索词的公开版本文章：
 * 将词条过滤与相关性加权排序（标题 > 分类/标签 > 摘要 > 正文）下推到 PostgreSQL，
 * 避免仅按发布时间倒序截断导致高相关早期文章被漏召回。
 */
export async function listPublishedPostDocuments(
  database: Pick<AppDatabase, 'select'>,
  options: { terms?: string[]; limit?: number } = {},
): Promise<PublishedPostSearchDocument[]> {
  const effectivePublishedAt = sql<string>`coalesce(${postRevisions.customPublishedAt}, ${postPublications.publishedAt})`
  const terms = (options.terms ?? []).filter(Boolean).slice(0, 8)
  const limit = Math.min(Math.max(options.limit ?? 500, 1), 1000)

  const termPatterns = terms.map(term => `%${escapeSqlLikePattern(term)}%`)
  const termPredicates = termPatterns.map(pattern =>
    or(
      ilike(postRevisions.title, pattern),
      ilike(postRevisions.description, pattern),
      ilike(postRevisions.body, pattern),
      ilike(postRevisions.category, pattern),
      sql`array_to_string(${postRevisions.tags}, ' ') ilike ${pattern} escape '\\'`,
    ),
  )

  const query = database
    .select({
      id: posts.id,
      title: postRevisions.title,
      description: postRevisions.description,
      category: postRevisions.category,
      tags: postRevisions.tags,
      body: postRevisions.body,
      publishedAt: effectivePublishedAt,
    })
    .from(posts)
    .innerJoin(postPublished, eq(postPublished.postId, posts.id))
    .innerJoin(postPublications, eq(postPublications.id, postPublished.publicationId))
    .innerJoin(postRevisions, eq(postRevisions.id, postPublications.revisionId))

  if (termPredicates.length === 0) {
    return query.orderBy(desc(effectivePublishedAt), asc(posts.id)).limit(limit)
  }

  const scoreTerms = termPatterns.map(
    pattern =>
      sql<number>`(
        case when ${postRevisions.title} ilike ${pattern} escape '\\' then 100 else 0 end +
        case when ${postRevisions.category} ilike ${pattern} escape '\\' or array_to_string(${postRevisions.tags}, ' ') ilike ${pattern} escape '\\' then 40 else 0 end +
        case when ${postRevisions.description} ilike ${pattern} escape '\\' then 25 else 0 end +
        case when ${postRevisions.body} ilike ${pattern} escape '\\' then 5 else 0 end
      )`,
  )
  const relevanceScore = sql<number>`(${sql.join(scoreTerms, sql` + `)})`

  return query
    .where(and(...termPredicates))
    .orderBy(desc(relevanceScore), desc(effectivePublishedAt), asc(posts.id))
    .limit(limit)
}

export const DEFAULT_MAX_NON_ANCHOR_REVISIONS = 30

/**
 * 裁剪单篇文章超出的非锚点历史修订快照，防止高频保存导致 `post_revisions` 无限膨胀：
 * - 严格保留全部锚点：当前草稿（`post_drafts.revision_id`）、所有历史发布记录（`post_publications.revision_id`）、
 *   以及任何被保留修订通过 `restored_from_revision_id` 引用的溯源修订（闭包传递保护，绝不破坏外键）；
 * - 仅裁剪超出 `maxNonAnchorRevisions` 上限的最旧非锚点草稿快照，并先清理指向这些被裁剪修订的陈旧幂等回执。
 */
export async function prunePostRevisions(
  database: Pick<AppDatabase, 'select' | 'delete'>,
  postId: string,
  options: { maxNonAnchorRevisions?: number } = {},
): Promise<number> {
  const parsedId = postIdSchema.parse(postId)
  const maxKeep = Math.max(0, Math.trunc(options.maxNonAnchorRevisions ?? DEFAULT_MAX_NON_ANCHOR_REVISIONS))

  const allRevisions = await database
    .select({
      id: postRevisions.id,
      restoredFromRevisionId: postRevisions.restoredFromRevisionId,
    })
    .from(postRevisions)
    .where(eq(postRevisions.postId, parsedId))
    .orderBy(desc(postRevisions.id))

  if (allRevisions.length <= maxKeep + 1) return 0

  const [draftRow] = await database
    .select({ revisionId: postDrafts.revisionId })
    .from(postDrafts)
    .where(eq(postDrafts.postId, parsedId))
    .limit(1)

  const publicationRows = await database
    .select({ revisionId: postPublications.revisionId })
    .from(postPublications)
    .where(eq(postPublications.postId, parsedId))

  const keptIds = new Set<number>()
  if (draftRow) keptIds.add(draftRow.revisionId)
  for (const pub of publicationRows) keptIds.add(pub.revisionId)

  let nonAnchorKept = 0
  for (const rev of allRevisions) {
    if (keptIds.has(rev.id)) continue
    if (nonAnchorKept < maxKeep) {
      keptIds.add(rev.id)
      nonAnchorKept += 1
    }
  }

  // 传递闭包：凡是被已保留修订通过 restored_from_revision_id 引用的早期修订一律保留
  const restoreTargetById = new Map<number, number | null>(
    allRevisions.map(rev => [rev.id, rev.restoredFromRevisionId]),
  )
  const queue = Array.from(keptIds)
  while (queue.length > 0) {
    const id = queue.pop()!
    const target = restoreTargetById.get(id)
    if (target != null && !keptIds.has(target)) {
      keptIds.add(target)
      queue.push(target)
    }
  }

  const prunableIds = allRevisions.filter(rev => !keptIds.has(rev.id)).map(rev => rev.id)
  if (prunableIds.length === 0) return 0

  await database
    .delete(postWriteReceipts)
    .where(and(eq(postWriteReceipts.postId, parsedId), inArray(postWriteReceipts.revisionId, prunableIds)))

  await database
    .delete(postRevisions)
    .where(and(eq(postRevisions.postId, parsedId), inArray(postRevisions.id, prunableIds)))

  return prunableIds.length
}

/** 读取文章已缓存的预渲染 Mermaid 静态 SVG 映射（用于公开阅读页 0KB Mermaid 运行时渲染）。 */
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

/**
 * 服务端二次清洗并落库文章的预渲染亮/暗 Mermaid SVG 缓存：
 * - 按 `(postId, sourceHash)` 幂等 upsert；
 * - 仅清理既不在本次提交集合、也不被当前已发布版本正文引用的孤儿缓存，避免仅“保存草稿”修改图表时误删线上已发布页面的静态 SVG。
 */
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
    const [existingPost] = await tx
      .select({ id: posts.id })
      .from(posts)
      .where(eq(posts.id, parsedId))
      .limit(1)
    if (!existingPost) return 0

    const keepHashes = new Set<string>(sanitizedEntries.map(entry => entry.sourceHash))
    const published = await getPublishedPost(tx, parsedId)
    if (published) {
      for (const block of extractMermaidBlocks(published.body)) {
        keepHashes.add(hashMermaidSource(block))
      }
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
