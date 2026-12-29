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
      description: '列出全站所有已公开的文章标题、摘录与日期。',
      inputSchema: agentToolInputSchemas.list_published_posts,
      execute: async (): Promise<PublishedPostSummaryOutput> => {
        const posts = await createPostStore(database).listPublicPosts()
        return {
          posts: posts.map(post => ({
            id: post.id,
            title: post.title,
            excerpt: post.excerpt,
            date: post.date,
          })),
        }
      },
    }),

    read_published_post: tool({
      description:
        '读取指定公开文章的正文（不包含私密文章）。超过 8,000 字符时自动返回全文标题大纲（toc）与 nextOffset，可传入 offset / limit 分段续读后半段与结尾。',
      inputSchema: agentToolInputSchemas.read_published_post,
      execute: async ({ postId, offset, limit }): Promise<PublishedPostOutput> => {
        const post = await createPostStore(database).getPublicPost(postId)
        if (!post) {
          return { found: false, message: '未找到该公开文章。' }
        }
        const bounded = slicePostBody(post.body, { offset, limit })
        return {
          found: true,
          id: post.id,
          title: post.title,
          excerpt: post.excerpt,
          date: post.date,
          body: bounded.text,
          truncated: bounded.truncated,
          originalChars: bounded.originalChars,
          offset: bounded.offset,
          nextOffset: bounded.nextOffset,
          toc: bounded.toc,
        }
      },
    }),
  }
}

/** 计算实时编辑内容指纹（用于 Turn 1 审批预览与 Turn 2 执行落地的基线一致性校验）。 */
export function computeLiveDraftBaselineDigest(draft: {
  id: string
  versionId: string | null
  title: string
  date?: string | null
  body: string
}): string {
  const normalizedBody = draft.body.replaceAll('\r\n', '\n')
  return createHash('sha256')
    .update(`${draft.id}\0${draft.versionId ?? 'null'}\0${draft.title}\0${draft.date ?? ''}\0${normalizedBody}`)
    .digest('hex')
    .slice(0, 16)
}

/** 构造管理员读写工具集，直接复用各领域模块的 PostgreSQL Store。 */
export function createAdminAgentTools({
  database,
  storage,
  conversationId = null,
  liveDraft = null,
  approvedPatchBaselines = null,
}: {
  database: AppDatabase
  storage: MediaStorage
  conversationId?: string | null
  liveDraft?: AdminLiveDraftContext | null
  approvedPatchBaselines?: ReadonlyMap<string, string> | null
}) {
  const convScope = conversationId ?? 'ephemeral'
  const sharedReadTools = createSharedSiteReadTools(database)
  return {
    search_site: sharedReadTools.search_site,

    list_all_posts: tool({
      description: '列出全站所有服务器文章（含 public 公开与 private 私密文章、当前版本 ID 与更新时间）。',
      inputSchema: agentToolInputSchemas.list_all_posts,
      execute: async (): Promise<AdminPostSummaryOutput> => {
        const posts = await createPostStore(database).listPosts()
        return {
          posts: posts.map(post => ({
            id: post.id,
            title: post.title,
            excerpt: post.excerpt,
            date: post.date,
            visibility: post.visibility,
            currentVersionId: post.currentVersionId,
            updatedAt: post.updatedAt,
          })),
        }
      },
    }),

    read_post_draft: tool({
      description:
        '读取指定服务器文章的当前内容、可见性及 currentVersionId。超过 8,000 字符时自动返回全文标题大纲（toc）与 nextOffset，可传入 offset / limit 分段续读后文。',
      inputSchema: agentToolInputSchemas.read_post_draft,
      execute: async ({ postId, offset, limit }): Promise<AdminDraftOutput> => {
        const post = await createPostStore(database).getPost(postId)
        if (!post) {
          return { found: false, message: '未找到该文章。' }
        }
        const bounded = slicePostBody(post.body, { offset, limit })
        return {
          found: true,
          id: post.id,
          versionId: post.currentVersionId,
          visibility: post.visibility,
          title: post.title,
          date: post.date,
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
        '创建全新私密文章（postId 传 null），或对已有文章生成待落入编辑区的改稿提案（绝不直接修改或公开已有服务器文章）。修改已有文章前必须先调用 read_post_draft 获取当前 versionId 并传入 expectedVersionId。',
      inputSchema: agentToolInputSchemas.save_post_draft,
      execute: async (
        { postId, expectedVersionId, title, body },
        { toolCallId },
      ): Promise<SavePostDraftToolOutput> => {
        if (postId === null && expectedVersionId !== null) {
          return {
            status: 'invalid',
            message: '新建文章时 expectedVersionId 必须传 null。',
          }
        }
        if (
          body.includes('...(正文已截断') ||
          body.includes('...[正文已分段截断') ||
          body.includes('...[正文分段末尾') ||
          body.includes('已到达或超过正文末尾')
        ) {
          return {
            status: 'invalid',
            message: '检测到正文中包含截断或分段提示标记，已拒绝整篇覆盖以免丢失长文章内容。',
          }
        }

        // 修改已有文章：仅核验基线后返回编辑区提案，绝不自动覆盖或公开线上文章
        if (postId !== null) {
          const existingPost = await createPostStore(database).getPost(postId)
          if (!existingPost) {
            return { status: 'invalid', message: '未找到要修改的服务器文章。' }
          }
          if (expectedVersionId === null) {
            return {
              status: 'invalid',
              message: '修改已有文章前请先调用 read_post_draft 获取最新 versionId 并传入 expectedVersionId。',
            }
          }
          if (existingPost.currentVersionId !== expectedVersionId) {
            return {
              status: 'conflict',
              message: '文章版本已更新（versionId 不匹配），请先调用 read_post_draft 读取最新版本后再重试。',
              currentVersionId: existingPost.currentVersionId,
            }
          }
          return {
            status: 'proposed',
            postId: existingPost.id,
            versionId: existingPost.currentVersionId,
            title,
            body,
            editorHref: routes.admin.post(existingPost.id),
          }
        }

        // 新建文章：以 private 可见性写入服务器，绝不自动公开
        const targetPostId = deterministicUuid(`nimora:agent-post:${convScope}:${toolCallId}`)
        const operationId = deterministicUuid(`nimora:agent-op:${convScope}:${toolCallId}`)

        const result = await createWritingStore(database).push({
          postId: targetPostId,
          operationId,
          expectedVersionId: null,
          visibility: 'private',
          content: {
            title,
            date: null,
            body,
            category: '',
            tags: [],
            coverImage: '',
          },
        })

        if (result.status === 'conflict') {
          return {
            status: 'conflict',
            message: '文章已被其他操作更新，请重新核对后再试。',
            currentVersionId: result.current?.currentVersionId ?? null,
          }
        }
        if (result.status === 'invalid') {
          return { status: 'invalid', message: result.message }
        }

        const { post } = result.value
        return {
          status: 'saved',
          action: 'created',
          draft: {
            id: post.id,
            versionId: post.currentVersionId,
            visibility: 'private',
            title: post.title,
            date: post.date,
            updatedAt: post.updatedAt,
          },
          editorHref: routes.admin.post(post.id),
          historyHref: routes.admin.postHistory(post.id),
        }
      },
    }),

    patch_post_draft: tool({
      description:
        '对已有文章做局部增量改稿，批准后将结果落入当前编辑区供作者审阅并由作者决定保存本地草稿或 Push（绝不自动改动或公开服务器文章）。调用前必须先通过 read_post_draft 获取最新 versionId 并传入 expectedVersionId；每条 edit 的 target 仅传包含改动句的最小唯一上下文（建议 20~60 字）。',
      inputSchema: agentToolInputSchemas.patch_post_draft,
      execute: async (
        { postId, expectedVersionId, title, edits },
        { toolCallId },
      ): Promise<SavePostDraftToolOutput> => {
        const existingPost = await createPostStore(database).getPost(postId)
        if (!existingPost) {
          return { status: 'invalid', message: '未找到要局部修改的文章。' }
        }
        if (existingPost.currentVersionId !== expectedVersionId) {
          return {
            status: 'conflict',
            message: '文章已被更新（versionId 不匹配），请先调用 read_post_draft 读取最新版本后再重试。',
            currentVersionId: existingPost.currentVersionId,
          }
        }

        const approvedBaseline = approvedPatchBaselines?.get(toolCallId) ?? null
        let useLiveBaseline =
          liveDraft != null &&
          liveDraft.id === postId &&
          liveDraft.versionId === expectedVersionId

        if (approvedBaseline === 'db') {
          // Turn 1 审批预览基于服务端版本生成，Turn 2 强制保持同一服务端基线
          useLiveBaseline = false
        } else if (approvedBaseline) {
          // Turn 1 审批预览基于实时编辑区生成，Turn 2 必须核验 liveDraft 指纹完全一致
          if (
            !useLiveBaseline ||
            !liveDraft ||
            computeLiveDraftBaselineDigest(liveDraft) !== approvedBaseline
          ) {
            return {
              status: 'conflict',
              message: '编辑区内容在审批期间发生变化，为避免预览与落入编辑区不一致已取消本次应用，请重新生成补丁并确认。',
              currentVersionId: existingPost.currentVersionId,
            }
          }
        }

        const baseBody = useLiveBaseline && liveDraft ? liveDraft.body : existingPost.body
        const baseTitle = useLiveBaseline && liveDraft ? liveDraft.title : existingPost.title
        const resolvedTitle = title ?? (baseTitle.trim() ? baseTitle : existingPost.title)

        const patched = applyDraftBodyPatches(baseBody, edits)
        if (!patched.ok) {
          return { status: 'invalid', message: patched.message }
        }

        return {
          status: 'proposed',
          postId: existingPost.id,
          versionId: existingPost.currentVersionId,
          title: resolvedTitle,
          body: patched.body,
          editorHref: routes.admin.post(existingPost.id),
        }
      },
    }),
  }
}
