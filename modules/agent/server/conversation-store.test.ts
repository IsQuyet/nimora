// @vitest-environment node
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { eq } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  closeDatabaseConnections,
  initializeDatabase,
  openDatabase,
  type ManagedDatabase,
} from '@/lib/server/database'
import { posts } from '@/modules/posts/server/schema'
import { createWritingStore } from '@/modules/posts/server/writing-store'
import { createTestDraft } from '@/test/post-commands'
import type { AdminAgentUIMessage } from '../model'
import { createAgentConversationStore } from './conversation-store'

let directory: string
let filename: string
let database: ManagedDatabase

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'nim-agent-conv-'))
  filename = join(directory, 'pgdata')
  await initializeDatabase(filename)
  database = await openDatabase(filename)
})

afterEach(async () => {
  await database?.close()
  await closeDatabaseConnections()
  if (directory) rmSync(directory, { recursive: true, force: true })
})

describe('Agent 会话与轨迹持久化存储', () => {
  it('能保存消息、记录运行轨迹、推导标题并在关联文章删除后保留会话', async () => {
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

    const list = await store.listConversations()
    expect(list).toHaveLength(1)

    expect(await store.deleteConversation(conversationId)).toBe(true)
    expect(await store.getConversation(conversationId)).toBeNull()
  })
})
