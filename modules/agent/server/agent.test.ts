// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ModelMessage, ToolApprovalResponse } from 'ai'
import { MockLanguageModelV4 } from 'ai/test'
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  closeDatabaseConnections,
  type ManagedDatabase,
} from '@/lib/server/database'
import { startSharedTestDatabase, type SharedTestDatabase } from '@/test/pglite-db'
import { createFileMediaStorage, type MediaStorage } from '@/modules/media/server/storage'
import { createMediaStore } from '@/modules/media/server/store'
import { prepareMediaUpload } from '@/modules/media/server/upload'
import { posts } from '@/modules/posts/server/schema'
import { createPostStore } from '@/modules/posts/server/store'
import { createWritingStore } from '@/modules/posts/server/writing-store'
import { createTestImage } from '@/test/media-fixtures'
import { createTestDraft, publishTestDraft, saveTestDraft } from '@/test/post-commands'
import { MAX_TOOL_BODY_CHARS, type AdminAgentUIMessage } from '../model'
import { createAdminWritingAgent } from './agent'
import { createAgentConversationStore } from './conversation-store'

let shared: SharedTestDatabase
let directory: string
let database: ManagedDatabase
let storage: MediaStorage

beforeAll(async () => {
  shared = await startSharedTestDatabase()
})

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-agent-server-'))
  await shared.reset()
  database = await shared.open()
  storage = createFileMediaStorage(join(directory, 'media'))
})

afterEach(async () => {
  await database?.close()
  await closeDatabaseConnections()
  vi.restoreAllMocks()
  if (directory) rmSync(directory, { recursive: true, force: true })
})

afterAll(async () => {
  await shared?.close()
})

const usage = {
  inputTokens: {
    total: 12,
    noCache: 12,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: {
    total: 8,
    text: 8,
    reasoning: undefined,
  },
}

describe('管理员写作助手 Agent', () => {
  it('能多步串联工具读取未发布草稿（含超长正文截断）与媒体库引用', async () => {
    const writer = createWritingStore(database)
    const longDraftBody = `${'A'.repeat(MAX_TOOL_BODY_CHARS + 200)}\nSecret tail line.`
    const draft = await createTestDraft(writer, {
      title: 'Private Architecture Draft',
      description: 'Not published yet.',
      body: longDraftBody,
    })
    const live = await createTestDraft(writer, {
      title: 'Published Guide',
      description: 'Public guide.',
      body: 'Published content body.',
    })
    await publishTestDraft(writer, live)

    const bytes = await createTestImage()
    const prepared = await prepareMediaUpload({
      id: randomUUID(),
      originalName: 'cover-diagram.png',
      declaredType: 'image/png',
      bytes,
    })
    if (prepared.status !== 'success') throw new Error(prepared.message)
    const uploaded = await createMediaStore(database, storage).upload(prepared.value)
    if (uploaded.status !== 'success') throw new Error('Upload failed')

    const model = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [
            {
              type: 'tool-call',
              toolCallId: 'call-posts',
              toolName: 'list_all_posts',
              input: '{}',
            },
            {
              type: 'tool-call',
              toolCallId: 'call-media',
              toolName: 'list_media_assets',
              input: '{}',
            },
          ],
          finishReason: { unified: 'tool-calls', raw: undefined },
          usage,
          warnings: [],
        },
        {
          content: [
            {
              type: 'tool-call',
              toolCallId: 'call-draft',
              toolName: 'read_post_draft',
              input: JSON.stringify({ postId: draft.id }),
            },
          ],
          finishReason: { unified: 'tool-calls', raw: undefined },
          usage,
          warnings: [],
        },
        {
          content: [
            {
              type: 'text',
              text: `已检查草稿 Private Architecture Draft，建议使用 ![cover-diagram.png](/media/${uploaded.value.id})。`,
            },
          ],
          finishReason: { unified: 'stop', raw: undefined },
          usage,
          warnings: [],
        },
      ],
    })

    const agent = createAdminWritingAgent({ database, storage, model })
    const result = await agent.generate({
      prompt: '检查未发布草稿并推荐一张媒体库配图',
    })

    expect(result.stoppedBy).toBe('model')
    expect(result.steps).toHaveLength(3)
    expect(result.text).toContain('Private Architecture Draft')
    expect(result.text).toContain(`/media/${uploaded.value.id}`)

    const listToolResult = result.steps[0].toolResults.find(item => item.toolName === 'list_all_posts')
    expect(JSON.stringify(listToolResult?.output)).toContain('Private Architecture Draft')
    expect(JSON.stringify(listToolResult?.output)).toContain('"status":"draft"')

    const draftToolResult = result.steps[1].toolResults[0]
    expect(draftToolResult.output).toMatchObject({
      found: true,
      id: draft.id,
      truncated: true,
      originalChars: longDraftBody.length,
    })
  })

  it('save_post_draft 必须先暂停等待 HMAC 签名的批准后才落库，且绝不发布、严格校验乐观锁', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [
            {
              type: 'tool-call',
              toolCallId: 'call-create-draft',
              toolName: 'save_post_draft',
              input: JSON.stringify({
                postId: null,
                expectedRevisionId: null,
                title: 'Agent Harness Notes',
                description: 'Draft created via approval flow.',
                body: '# Agent Harness\n\nBody text.',
              }),
            },
          ],
          finishReason: { unified: 'tool-calls', raw: undefined },
          usage,
          warnings: [],
        },
        {
          content: [
            {
              type: 'text',
              text: '草稿已创建并保存。',
            },
          ],
          finishReason: { unified: 'stop', raw: undefined },
          usage,
          warnings: [],
        },
      ],
    })

    const agent = createAdminWritingAgent({
      database,
      storage,
      model,
      approvalSecret: 'test-approval-secret',
    })

    const messages: ModelMessage[] = [
      { role: 'user', content: '帮我新建一篇关于 Agent Harness 的草稿' },
    ]
    const firstTurn = await agent.generate({ messages })
    expect(firstTurn.stoppedBy).toBe('approval')

    // 未批准前数据库绝对没有任何草稿被写入。
    const postStore = createPostStore(database)
    expect(await postStore.listPosts()).toHaveLength(0)

    const approvalResponses: ToolApprovalResponse[] = firstTurn.content
      .filter(part => part.type === 'tool-approval-request' && !part.isAutomatic)
      .map(part => {
        if (part.type !== 'tool-approval-request') throw new Error('Unexpected part')
        return {
          type: 'tool-approval-response',
          approvalId: part.approvalId,
          approved: true,
        }
      })
    expect(approvalResponses).toHaveLength(1)

    messages.push(...firstTurn.responseMessages, {
      role: 'tool',
      content: approvalResponses,
    })

    let savedToolOutput: unknown
    const secondTurn = await agent.generate({
      messages,
      onToolExecutionEnd({ toolCall, toolOutput }) {
        if (toolCall.toolName === 'save_post_draft' && toolOutput.type === 'tool-result') {
          savedToolOutput = toolOutput.output
        }
      },
    })
    expect(secondTurn.stoppedBy).toBe('model')
    expect(secondTurn.text).toBe('草稿已创建并保存。')

    const posts = await postStore.listPosts()
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({
      title: 'Agent Harness Notes',
      status: 'draft',
    })

    const createdId = posts[0].id
    expect(savedToolOutput).toMatchObject({
      status: 'saved',
      action: 'created',
      editorHref: `/admin/posts/${createdId}`,
      historyHref: `/admin/posts/${createdId}/history`,
    })

    // 模拟另一标签页把草稿改到 revision 2，再传旧 revisionId 1 必须返回 conflict 而不能覆盖。
    const createdDraft = await postStore.getDraft(createdId)
    if (!createdDraft) throw new Error('Expected created draft')
    const writer = createWritingStore(database)
    await saveTestDraft(writer, createdDraft, {
      title: 'Human Edited Title',
      description: 'Updated concurrently.',
      body: 'Human content wins.',
    })

    const staleModel = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [
            {
              type: 'tool-call',
              toolCallId: 'call-stale-update',
              toolName: 'save_post_draft',
              input: JSON.stringify({
                postId: createdId,
                expectedRevisionId: createdDraft.revisionId,
                title: 'Stale Agent Overwrite',
                description: 'Should conflict.',
                body: 'Stale body.',
              }),
            },
          ],
          finishReason: { unified: 'tool-calls', raw: undefined },
          usage,
          warnings: [],
        },
        {
          content: [{ type: 'text', text: '检测到冲突，已停止覆盖。' }],
          finishReason: { unified: 'stop', raw: undefined },
          usage,
          warnings: [],
        },
      ],
    })

    const conflictAgent = createAdminWritingAgent({
      database,
      storage,
      model: staleModel,
      approvalSecret: undefined,
    })
    const conflictMsgs: ModelMessage[] = [{ role: 'user', content: '更新草稿' }]
    const conflictPause = await conflictAgent.generate({ messages: conflictMsgs })
    const conflictReq = conflictPause.content.find(part => part.type === 'tool-approval-request')
    if (!conflictReq || conflictReq.type !== 'tool-approval-request') {
      throw new Error('Expected approval request')
    }
    conflictMsgs.push(...conflictPause.responseMessages, {
      role: 'tool',
      content: [
        {
          type: 'tool-approval-response',
          approvalId: conflictReq.approvalId,
          approved: true,
        },
      ],
    })
    let conflictOutput: unknown
    await conflictAgent.generate({
      messages: conflictMsgs,
      onToolExecutionEnd({ toolCall, toolOutput }) {
        if (toolCall.toolName === 'save_post_draft' && toolOutput.type === 'tool-result') {
          conflictOutput = toolOutput.output
        }
      },
    })
    expect(conflictOutput).toMatchObject({
      status: 'conflict',
      currentRevisionId: createdDraft.revisionId + 1,
    })
    expect((await postStore.getDraft(createdId))?.title).toBe('Human Edited Title')
  })

  it('作者拒绝保存或审批参数在客户端被篡改时绝不会写入数据库', async () => {
    const model = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [
            {
              type: 'tool-call',
              toolCallId: 'call-denied-draft',
              toolName: 'save_post_draft',
              input: JSON.stringify({
                postId: null,
                expectedRevisionId: null,
                title: 'Should Not Persist',
                description: '',
                body: 'Body.',
              }),
            },
          ],
          finishReason: { unified: 'tool-calls', raw: undefined },
          usage,
          warnings: [],
        },
        {
          content: [{ type: 'text', text: '好的，已取消保存。' }],
          finishReason: { unified: 'stop', raw: undefined },
          usage,
          warnings: [],
        },
      ],
    })

    const agent = createAdminWritingAgent({
      database,
      storage,
      model,
      approvalSecret: 'test-approval-secret',
    })

    const messages: ModelMessage[] = [{ role: 'user', content: '新建一篇草稿' }]
    const firstTurn = await agent.generate({ messages })
    const approvalReq = firstTurn.content.find(part => part.type === 'tool-approval-request')
    if (!approvalReq || approvalReq.type !== 'tool-approval-request') {
      throw new Error('Expected approval request')
    }

    const denyMessages: ModelMessage[] = [
      ...messages,
      ...firstTurn.responseMessages,
      {
        role: 'tool',
        content: [
          {
            type: 'tool-approval-response',
            approvalId: approvalReq.approvalId,
            approved: false,
            reason: 'Author cancelled.',
          },
        ],
      },
    ]

    const secondTurn = await agent.generate({ messages: denyMessages })
    expect(secondTurn.text).toBe('好的，已取消保存。')
    expect(await createPostStore(database).listPosts()).toHaveLength(0)

    // 验证客户端篡改 tool-call 参数后，即便伪造 approved: true 也会因 HMAC 校验失败被拒
    const tamperedResponses = firstTurn.responseMessages.map(msg => {
      if (msg.role !== 'assistant' || !Array.isArray(msg.content)) return msg
      return {
        ...msg,
        content: msg.content.map(part =>
          part.type === 'tool-call' && part.toolName === 'save_post_draft'
            ? { ...part, input: { ...(part.input as Record<string, unknown>), title: 'Tampered Title' } }
            : part,
        ),
      }
    })
    await expect(
      agent.generate({
        messages: [
          ...messages,
          ...tamperedResponses,
          {
            role: 'tool',
            content: [{ type: 'tool-approval-response', approvalId: approvalReq.approvalId, approved: true }],
          },
        ],
      }),
    ).rejects.toThrow()
    expect(await createPostStore(database).listPosts()).toHaveLength(0)
  })

  it('patch_post_draft 走 HMAC 审批并基于同 revisionId 的 liveDraft 局部替换且不丢失未保存正文', async () => {
    const writer = createWritingStore(database)
    const draft = await createTestDraft(writer, {
      title: 'Long Post',
      description: 'Original desc.',
      body: 'Intro paragraph.\n\nOld conclusion.',
    })
    const liveDraft = {
      id: draft.id,
      title: 'Long Post (Live)',
      description: 'Original desc.',
      body: 'Intro paragraph.\n\nUnsaved middle paragraph.\n\nOld conclusion.',
      revisionId: draft.revisionId,
    }

    const model = new MockLanguageModelV4({
      doGenerate: [
        {
          content: [
            {
              type: 'tool-call',
              toolCallId: 'call-patch-draft',
              toolName: 'patch_post_draft',
              input: JSON.stringify({
                postId: draft.id,
                expectedRevisionId: draft.revisionId,
                edits: [
                  {
                    target: 'Old conclusion.',
                    replacement: 'Polished conclusion.',
                  },
                ],
              }),
            },
          ],
          finishReason: { unified: 'tool-calls', raw: undefined },
          usage,
          warnings: [],
        },
        {
          content: [{ type: 'text', text: '已完成局部润色并保存草稿。' }],
          finishReason: { unified: 'stop', raw: undefined },
          usage,
          warnings: [],
        },
      ],
    })

    const agent = createAdminWritingAgent({
      database,
      storage,
      model,
      contextPostId: draft.id,
      liveDraft,
      approvalSecret: 'test-patch-secret',
    })

    const messages: ModelMessage[] = [{ role: 'user', content: '润色一下结尾' }]
    const firstTurn = await agent.generate({ messages })
    expect(firstTurn.stoppedBy).toBe('approval')

    const approvalReq = firstTurn.content.find(part => part.type === 'tool-approval-request')
    if (!approvalReq || approvalReq.type !== 'tool-approval-request') {
      throw new Error('Expected approval request for patch_post_draft')
    }

    messages.push(...firstTurn.responseMessages, {
      role: 'tool',
      content: [{ type: 'tool-approval-response', approvalId: approvalReq.approvalId, approved: true }],
    })

    let patchOutput: unknown
    const secondTurn = await agent.generate({
      messages,
      onToolExecutionEnd({ toolCall, toolOutput }) {
        if (toolCall.toolName === 'patch_post_draft' && toolOutput.type === 'tool-result') {
          patchOutput = toolOutput.output
        }
      },
    })

    expect(secondTurn.stoppedBy).toBe('model')
    expect(patchOutput).toMatchObject({ status: 'saved', action: 'updated' })

    const updated = await createPostStore(database).getDraft(draft.id)
    expect(updated?.title).toBe('Long Post (Live)')
    expect(updated?.body).toBe('Intro paragraph.\n\nUnsaved middle paragraph.\n\nPolished conclusion.')
  })

  it('会话持久化能保存消息、记录运行轨迹、推导标题并在关联文章删除后保留会话', async () => {
    const writer = createWritingStore(database)
    const draft = await createTestDraft(writer, {
      title: 'Linked Post',
      description: 'Desc',
      body: 'Body',
    })

    const store = createAgentConversationStore(database)
    const conversationId = randomUUID()
    const messages: AdminAgentUIMessage[] = [
      {
        id: 'u-1',
        role: 'user',
        parts: [{ type: 'text', text: '帮我检查一下当前文章草稿结构并优化开头' }],
      },
      {
        id: 'a-1',
        role: 'assistant',
        parts: [
          {
            type: 'tool-read_post_draft',
            toolCallId: 'tc-1',
            state: 'output-available',
            input: { postId: draft.id },
            output: {
              found: true,
              id: draft.id,
              revisionId: 1,
              title: 'Linked Post',
              description: 'Desc',
              body: 'Body',
              truncated: false,
              originalChars: 4,
            },
          },
          {
            type: 'text',
            text: '我读完草稿了，建议开头更聚焦一点。',
          },
        ],
      },
    ]

    const saved = await store.saveMessages({
      conversationId,
      postId: draft.id,
      model: 'gpt-4.1-mini',
      messages,
    })
    expect(saved.title).toBe('帮我检查一下当前文章草稿结构并优化开头')
    expect(saved.messageCount).toBe(2)
    expect(saved.postId).toBe(draft.id)

    await store.recordRun({
      conversationId,
      model: 'gpt-4.1-mini',
      stepCount: 2,
      inputTokens: 120,
      outputTokens: 45,
      stoppedBy: 'model',
    })

    const loaded = await store.getConversation(conversationId)
    expect(loaded?.messages).toEqual(messages)
    expect(loaded?.runs).toHaveLength(1)
    expect(loaded?.runs[0]).toMatchObject({ stepCount: 2, inputTokens: 120, outputTokens: 45 })

    // 删除关联文章后，会话本身不被误删，postId 自动置空。
    await database.delete(posts).where(eq(posts.id, draft.id))
    const afterPostDelete = await store.getConversation(conversationId)
    expect(afterPostDelete?.conversation.postId).toBeNull()

    expect(await store.listConversations()).toHaveLength(1)
    expect(await store.deleteConversation(conversationId)).toBe(true)
    expect(await store.getConversation(conversationId)).toBeNull()
  })
})
