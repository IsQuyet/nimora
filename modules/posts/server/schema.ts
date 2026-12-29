import { sql } from 'drizzle-orm'
import { check, foreignKey, index, integer, pgTable, primaryKey, text, unique } from 'drizzle-orm/pg-core'
import { mediaAssets } from '@/modules/media/server/schema'
import { postVisibilitySchema } from '../model'

const POST_VISIBILITY_VALUES = ['public', 'private'] as const

export const posts = pgTable(
  'posts',
  {
    id: text('id').primaryKey(),
    visibility: text('visibility', { enum: POST_VISIBILITY_VALUES }).notNull().default('public'),
    currentVersionId: text('current_version_id'),
    writeGeneration: integer('write_generation').notNull().default(1),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  table => [
    check(
      'posts_visibility_check',
      sql`${table.visibility} in (${sql.raw(postVisibilitySchema.options.map(v => `'${v}'`).join(', '))})`,
    ),
    index('posts_visibility_updated_idx').on(table.visibility, table.updatedAt),
  ],
)

export const postVersions = pgTable(
  'post_versions',
  {
    id: text('id').primaryKey(),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    seq: integer('seq').notNull(),
    title: text('title').notNull(),
    date: text('date'),
    body: text('body').notNull(),
    category: text('category').notNull().default(''),
    tags: text('tags').array().notNull().default(sql`'{}'::text[]`),
    coverImage: text('cover_image').notNull().default(''),
    createdAt: text('created_at').notNull(),
  },
  table => [
    unique('post_versions_post_id_id_unique').on(table.postId, table.id),
    unique('post_versions_post_id_seq_unique').on(table.postId, table.seq),
    index('post_versions_post_seq_idx').on(table.postId, table.seq),
  ],
)

/**
 * 保留的每个版本（当前版本及可回退历史版本）所引用的媒体资产：
 * - `onDelete: 'restrict'` 阻止删除仍被任一保留版本依赖的图片；
 * - 匿名公开访问严格要求该记录属于 `posts.visibility = 'public'` 且 `versionId = posts.currentVersionId`。
 */
export const postVersionMedia = pgTable(
  'post_version_media',
  {
    postId: text('post_id').notNull(),
    versionId: text('version_id').notNull(),
    mediaId: text('media_id')
      .notNull()
      .references(() => mediaAssets.id, { onDelete: 'restrict' }),
  },
  table => [
    primaryKey({
      name: 'post_version_media_pk',
      columns: [table.postId, table.versionId, table.mediaId],
    }),
    index('post_version_media_media_id_idx').on(table.mediaId),
    foreignKey({
      columns: [table.postId, table.versionId],
      foreignColumns: [postVersions.postId, postVersions.id],
    }).onDelete('cascade'),
  ],
)

/**
 * 当前版本正文引用的站内文章 UUID 与首次出现次序。
 * target_post_id 不设外键，避免批量互链导入受顺序约束或删文阻塞；
 * 公开阅读页查询时严格过滤双方 `posts.visibility = 'public'`。
 */
export const postLinks = pgTable(
  'post_links',
  {
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    targetPostId: text('target_post_id').notNull(),
    position: integer('position').notNull(),
  },
  table => [
    primaryKey({ name: 'post_links_pk', columns: [table.postId, table.targetPostId] }),
    index('post_links_target_post_id_idx').on(table.targetPostId),
  ],
)

/** 轻量请求幂等去重表，防止网络超时重试产生重复文章或重复版本。 */
export const postWriteReceipts = pgTable(
  'post_write_receipts',
  {
    operationId: text('operation_id').primaryKey(),
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    requestHash: text('request_hash').notNull(),
    versionId: text('version_id'),
    createdAt: text('created_at').notNull(),
  },
  table => [index('post_write_receipts_post_id_idx').on(table.postId)],
)

export const postMermaidSvgs = pgTable(
  'post_mermaid_svgs',
  {
    postId: text('post_id')
      .notNull()
      .references(() => posts.id, { onDelete: 'cascade' }),
    sourceHash: text('source_hash').notNull(),
    lightSvg: text('light_svg').notNull(),
    darkSvg: text('dark_svg').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  table => [primaryKey({ name: 'post_mermaid_svgs_pk', columns: [table.postId, table.sourceHash] })],
)
