import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { postContentSchema, type DraftPost, type PostContentInput, type PublishedPost } from '../modules/posts/model'
import type { WritingCommand, WritingStore } from '../modules/posts/writing'

async function write(writer: WritingStore, command: WritingCommand) {
  const result = await writer.write(command)
  assert.equal(result.status, 'success')
  return result.value
}

export async function createTestDraft(writer: WritingStore, content: PostContentInput, postId = randomUUID()): Promise<DraftPost> {
  return (await write(writer, {
    postId,
    operationId: randomUUID(),
    expectedRevisionId: null,
    intent: 'save',
    content: postContentSchema.parse(content),
  })).draft
}

export async function saveTestDraft(writer: WritingStore, draft: DraftPost, content: PostContentInput): Promise<DraftPost> {
  return (await write(writer, {
    postId: draft.id, operationId: randomUUID(), expectedRevisionId: draft.revisionId, intent: 'save',
    content: postContentSchema.parse(content),
  })).draft
}

export async function publishTestDraft(
  writer: WritingStore,
  draft: DraftPost,
  content: PostContentInput = draft,
): Promise<PublishedPost> {
  const parsed = postContentSchema.parse(content)
  const result = await write(writer, {
    postId: draft.id, operationId: randomUUID(), expectedRevisionId: draft.revisionId, intent: 'publish',
    content: parsed,
  })
  assert.ok(result.publication)
  return {
    ...parsed,
    id: result.draft.id,
    revisionId: result.draft.revisionId,
    publicationId: result.publication.id,
    createdAt: result.draft.createdAt,
    publishedAt: result.publication.publishedAt,
  }
}
