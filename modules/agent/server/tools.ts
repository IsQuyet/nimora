import 'server-only'
import { createHash } from 'node:crypto'
import { tool } from 'ai'
import { routes } from '@/lib/routes'
import type { AppDatabase } from '@/lib/server/database'
import { createGalleryStore } from '@/modules/gallery/server/store'
import { formatMarkdownImage } from '@/modules/media/model'
import type { MediaStorage } from '@/modules/media/server/storage'
import { createMediaStore } from '@/modules/media/server/store'
import { createPostStore } from '@/modules/posts/server/store'
import { createWritingStore } from '@/modules/posts/server/writing-store'
import { searchSiteDatabase } from '@/modules/search/server/search'
import { createSiteStore } from '@/modules/site/server/site-store'
import { slicePostBody } from '../body-slice'
import { applyDraftBodyPatches } from '../draft-patch'
import type { AdminLiveDraftContext } from './request-validation'
import {
  agentToolInputSchemas,
  type AdminDraftOutput,
  type AdminPostSummaryOutput,
  type MediaAssetsToolOutput,
  type PublishedGalleryToolOutput,
  type PublishedPostOutput,
  type PublishedPostSummaryOutput,
  type SavePostDraftToolOutput,
  type SearchSiteToolOutput,
} from '../model'

/** 从 toolCallId 确定性派生合法 UUIDv4 格式标识，确保同一工具调用重试时具备幂等性。 */
function deterministicUuid(seed: string): string {
  const bytes = Buffer.from(createHash('sha256').update(seed).digest().subarray(0, 16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`
}

function createSharedSiteReadTools(database: AppDatabase) {
  return {
    search_site: tool({
      description: '在已公开的文章与画廊中执行站内关键词检索，用于查找已有公开内容。',
      inputSchema: agentToolInputSchemas.search_site,
      execute: async ({ q, scope }): Promise<SearchSiteToolOutput> => {
        const result = await searchSiteDatabase(database, { q, scope, limit: 10 })
        return {
          total: result.total,
          hits: result.hits.map(hit =>
            hit.kind === 'post'
              ? {
                  kind: hit.kind,
                  id: hit.id,
                  title: hit.title,
                  description: hit.description,
                  excerpt: hit.excerptSegments.map(segment => segment.text).join(''),
                  href: hit.href,
                }
              : {
                  kind: hit.kind,
                  id: hit.id,
                  title: hit.title,
                  caption: hit.caption,
                  location: hit.location,
                  href: hit.href,
                },
          ),
        }
      },
    }),

    list_published_gallery: tool({
      description: '列出已公开发布的画廊作品（含标题、说明、拍摄地点与关联媒体 ID）。',
      inputSchema: agentToolInputSchemas.list_published_gallery,
      execute: async (): Promise<PublishedGalleryToolOutput> => {
        const items = await createGalleryStore(database).listPublished()
        return {
          items: items.map(item => ({
            id: item.id,
            mediaId: item.mediaId,
            title: item.title,
            caption: item.caption,
            location: item.location,
            takenAt: item.takenAt,
          })),
        }
      },
    }),

    get_site_config: tool({
      description: '读取站点配置、作者资料、代表项目清单与工作经历。',
      inputSchema: agentToolInputSchemas.get_site_config,
      execute: async () => createSiteStore(database).getConfig(),
    }),
  }
}

/**
 * 构造公开访客只读工具集，严格限制为已发布文章、画廊、站内搜索与站点资料，绝不读取草稿或未公开媒体。
 */
export function createPublicAgentTools({ database }: { database: AppDatabase }) {
  return {
    ...createSharedSiteReadTools(database),

    list_published_posts: tool({
      description: '列出全站所有已公开发布的文章标题、简介与发布时间。',
      inputSchema: agentToolInputSchemas.list_published_posts,
      execute: async (): Promise<PublishedPostSummaryOutput> => {
        const posts = await createPostStore(database).listPublishedPosts()
        return {
          posts: posts.map(post => ({
            id: post.id,
            title: post.title,
            description: post.description,
            publishedAt: post.publishedAt,
          })),
        }
      },
    }),

    read_published_post: tool({
      description:
        '读取指定已发布文章的公开正文（不包含未发布草稿）。超过 8,000 字符时自动返回全文标题大纲（toc）与 nextOffset，可传入 offset / limit 分段续读后半段与结尾。',
      inputSchema: agentToolInputSchemas.read_published_post,
      execute: async ({ postId, offset, limit }): Promise<PublishedPostOutput> => {
        const post = await createPostStore(database).getPublishedPost(postId)
        if (!post) {
          return { found: false, message: '未找到该已发布文章。' }
        }
        const bounded = slicePostBody(post.body, { offset, limit })
        return {
          found: true,
          id: post.id,
          title: post.title,
          description: post.description,
          body: bounded.text,
          truncated: bounded.truncated,
          originalChars: bounded.originalChars,
          offset: bounded.offset,
          nextOffset: bounded.nextOffset,
          toc: bounded.toc,
          publishedAt: post.publishedAt,
        }
      },
    }),
  }
}

/** 构造管理员读写工具集，直接复用各领域模块的 PostgreSQL Store。 */
export function createAdminAgentTools({
  database,
  storage,
  liveDraft = null,
}: {
  database: AppDatabase
  storage: MediaStorage
  liveDraft?: AdminLiveDraftContext | null
}) {
  const sharedReadTools = createSharedSiteReadTools(database)
  return {
    search_site: sharedReadTools.search_site,

    list_all_posts: tool({
      description: '列出全站所有文章（包含 draft 草稿、modified 未发布修改、published 已发布）。',
      inputSchema: agentToolInputSchemas.list_all_posts,
      execute: async (): Promise<AdminPostSummaryOutput> => {
        const posts = await createPostStore(database).listPosts()
        return {
          posts: posts.map(post => ({
            id: post.id,
            title: post.title,
            description: post.description,
            status: post.status,
            updatedAt: post.updatedAt,
          })),
        }
      },
    }),

    read_post_draft: tool({
      description:
        '读取指定文章的最新草稿（含未发布修改）及 revisionId。超过 8,000 字符时自动返回全文标题大纲（toc）与 nextOffset，可传入 offset / limit 分段续读后文。',
      inputSchema: agentToolInputSchemas.read_post_draft,
      execute: async ({ postId, offset, limit }): Promise<AdminDraftOutput> => {
        const draft = await createPostStore(database).getDraft(postId)
        if (!draft) {
          return { found: false, message: '未找到该文章草稿。' }
        }
        const bounded = slicePostBody(draft.body, { offset, limit })
        return {
          found: true,
          id: draft.id,
          revisionId: draft.revisionId,
          title: draft.title,
          description: draft.description,
          body: bounded.text,
          truncated: bounded.truncated,
          originalChars: bounded.originalChars,
          offset: bounded.offset,
          nextOffset: bounded.nextOffset,
          toc: bounded.toc,
        }
      },
    }),

    list_published_gallery: sharedReadTools.list_published_gallery,

    list_media_assets: tool({
      description: '列出媒体库中所有已就绪图片及其可直接插入 Markdown 的引用语法（![name](/media/id)）。',
      inputSchema: agentToolInputSchemas.list_media_assets,
      execute: async (): Promise<MediaAssetsToolOutput> => {
        const assets = await createMediaStore(database, storage).list()
        return {
          assets: assets
            .filter(asset => asset.state === 'ready')
            .map(asset => ({
              id: asset.id,
              originalName: asset.originalName,
              width: asset.width,
              height: asset.height,
              markdownImage: formatMarkdownImage(asset.id, asset.originalName),
            })),
        }
      },
    }),

    get_site_config: sharedReadTools.get_site_config,

    save_post_draft: tool({
      description:
        '创建新文章草稿或更新已有草稿（仅保存草稿，绝不发布）。更新已有草稿前必须先调用 read_post_draft 获取当前 revisionId，并在调用时一并传入以防覆盖并发编辑。',
      inputSchema: agentToolInputSchemas.save_post_draft,
      execute: async (
        { postId, expectedRevisionId, title, description, body },
        { toolCallId },
      ): Promise<SavePostDraftToolOutput> => {
        if (postId === null && expectedRevisionId !== null) {
          return {
            status: 'invalid',
            message: '新建草稿时 expectedRevisionId 必须传 null。',
          }
        }
        if (postId !== null && expectedRevisionId === null) {
          return {
            status: 'invalid',
            message: '更新已有草稿前请先调用 read_post_draft 获取最新 revisionId 并传入 expectedRevisionId。',
          }
        }
        if (body.includes('...(正文已截断') || body.includes('...[正文已分段截断')) {
          return {
            status: 'invalid',
            message: '检测到正文中包含截断占位标记，已拒绝整篇覆盖保存以免丢失长文章后半段内容。',
          }
        }

        const isCreating = postId === null
        const targetPostId = postId ?? deterministicUuid(`nimora:agent-post:${toolCallId}`)
        const operationId = deterministicUuid(`nimora:agent-op:${toolCallId}`)
        const existingDraft = postId ? await createPostStore(database).getDraft(targetPostId) : null

        const result = await createWritingStore(database).write({
          postId: targetPostId,
          operationId,
          expectedRevisionId,
          intent: 'save',
          content: {
            title,
            description,
            body,
            category: existingDraft?.category ?? '',
            tags: existingDraft?.tags ?? [],
            coverImage: existingDraft?.coverImage ?? '',
            customPublishedAt: existingDraft?.customPublishedAt ?? null,
          },
        })

        if (result.status === 'conflict') {
          return {
            status: 'conflict',
            message: '草稿已被其他标签页修改（revisionId 不匹配），请先调用 read_post_draft 读取最新版本后再重试。',
            currentRevisionId: result.current?.revisionId ?? null,
          }
        }
        if (result.status === 'invalid') {
          return { status: 'invalid', message: result.message }
        }

        const { draft } = result.value
        return {
          status: 'saved',
          action: isCreating ? 'created' : 'updated',
          draft: {
            id: draft.id,
            revisionId: draft.revisionId,
            title: draft.title,
            description: draft.description,
            updatedAt: draft.updatedAt,
          },
          editorHref: routes.admin.post(draft.id),
          historyHref: routes.admin.postHistory(draft.id),
        }
      },
    }),

    patch_post_draft: tool({
      description:
        '对已有文章草稿做局部增量修改（仅保存草稿，绝不发布），特别适合长文章或局部润色。调用前必须先通过 read_post_draft 获取最新 revisionId 并传入 expectedRevisionId；每条 edit 的 target 仅传包含改动句的最小唯一上下文（建议 20~60 字），切勿整段冗余抄写。',
      inputSchema: agentToolInputSchemas.patch_post_draft,
      execute: async (
        { postId, expectedRevisionId, title, description, edits },
        { toolCallId },
      ): Promise<SavePostDraftToolOutput> => {
        const operationId = deterministicUuid(`nimora:agent-patch-op:${toolCallId}`)
        const writingStore = createWritingStore(database)

        // 先检查幂等回执：同一 toolCallId 重放时直接返回已提交的结果，避免误报乐观锁冲突
        const existingReceipt = await writingStore.inspect({ postId, operationId })
        if (existingReceipt.status === 'success') {
          const { draft } = existingReceipt.value
          return {
            status: 'saved',
            action: 'updated',
            draft: {
              id: draft.id,
              revisionId: draft.revisionId,
              title: draft.title,
              description: draft.description,
              updatedAt: draft.updatedAt,
            },
            editorHref: routes.admin.post(draft.id),
            historyHref: routes.admin.postHistory(draft.id),
          }
        }

        const existingDraft = await createPostStore(database).getDraft(postId)
        if (!existingDraft) {
          return { status: 'invalid', message: '未找到要局部修改的文章草稿。' }
        }
        if (existingDraft.revisionId !== expectedRevisionId) {
          return {
            status: 'conflict',
            message: '草稿已被其他标签页修改（revisionId 不匹配），请先调用 read_post_draft 读取最新版本后再重试。',
            currentRevisionId: existingDraft.revisionId,
          }
        }

        const useLiveBaseline =
          liveDraft != null &&
          liveDraft.id === postId &&
          liveDraft.revisionId === expectedRevisionId
        const baseBody = useLiveBaseline ? liveDraft.body : existingDraft.body
        const baseTitle = useLiveBaseline ? liveDraft.title : existingDraft.title
        const baseDescription = useLiveBaseline ? liveDraft.description : existingDraft.description

        const patched = applyDraftBodyPatches(baseBody, edits)
        if (!patched.ok) {
          return { status: 'invalid', message: patched.message }
        }

        const result = await writingStore.write({
          postId,
          operationId,
          expectedRevisionId,
          intent: 'save',
          content: {
            title: title ?? baseTitle,
            description: description ?? baseDescription,
            body: patched.body,
            category: existingDraft.category,
            tags: existingDraft.tags,
            coverImage: existingDraft.coverImage,
            customPublishedAt: existingDraft.customPublishedAt,
          },
        })

        if (result.status === 'conflict') {
          return {
            status: 'conflict',
            message: '草稿已被其他标签页修改（revisionId 不匹配），请先调用 read_post_draft 读取最新版本后再重试。',
            currentRevisionId: result.current?.revisionId ?? null,
          }
        }
        if (result.status === 'invalid') {
          return { status: 'invalid', message: result.message }
        }

        const { draft } = result.value
        return {
          status: 'saved',
          action: 'updated',
          draft: {
            id: draft.id,
            revisionId: draft.revisionId,
            title: draft.title,
            description: draft.description,
            updatedAt: draft.updatedAt,
          },
          editorHref: routes.admin.post(draft.id),
          historyHref: routes.admin.postHistory(draft.id),
        }
      },
    }),
  }
}
