import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import {
  postContentSchema,
  type PostContentInput,
  type PostVisibility,
  type ServerPost,
} from '../modules/posts/model'
import type { PushCommand, WritingStore } from '../modules/posts/writing'

async function push(writer: WritingStore, command: PushCommand) {
  const result = await writer.push(command)
  assert.equal(result.status, 'success')
  return result.value.post
}

export async function createTestPost(
  writer: WritingStore,
  content: PostContentInput,
  options: { postId?: string; visibility?: PostVisibility } = {},
): Promise<ServerPost> {
  return push(writer, {
    postId: options.postId ?? randomUUID(),
    operationId: randomUUID(),
    expectedVersionId: null,
    visibility: options.visibility ?? 'public',
    content: postContentSchema.parse(content),
  })
}

export async function pushTestUpdate(
  writer: WritingStore,
  current: ServerPost,
  content: PostContentInput,
): Promise<ServerPost> {
  return push(writer, {
    postId: current.id,
    operationId: randomUUID(),
    expectedVersionId: current.currentVersionId,
    expectedWriteGeneration: current.writeGeneration,
    content: postContentSchema.parse(content),
  })
}
