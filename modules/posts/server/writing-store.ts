import { createHash } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import {
  operationIdentitySchema,
  pushCommandSchema,
  type OperationIdentity,
  type PushCommand,
  type PushCommandInput,
  type PushResult,
  type ReceiptResult,
  type WritingStore,
} from '../writing'
import { posts, postWriteReceipts } from './schema'
import {
  contentOf,
  createServerPost,
  getServerPost,
  InvalidPublicationMediaError,
  updateServerPost,
} from './storage'

function requestHash(command: PushCommand) {
  return createHash('sha256')
    .update(
      JSON.stringify({
        postId: command.postId,
        operationId: command.operationId,
        expectedVersionId: command.expectedVersionId,
        expectedWriteGeneration: command.expectedWriteGeneration ?? null,
        visibility: command.visibility ?? null,
        content: contentOf(command.content),
      }),
    )
    .digest('hex')
}

async function getReceipt(database: Pick<AppDatabase, 'select'>, operationId: string) {
  const [row] = await database
    .select({
      postId: postWriteReceipts.postId,
      requestHash: postWriteReceipts.requestHash,
      versionId: postWriteReceipts.versionId,
    })
    .from(postWriteReceipts)
    .where(eq(postWriteReceipts.operationId, operationId))
    .limit(1)
  if (!row) return null
  const post = await getServerPost(database, row.postId)
  return { ...row, post }
}

export function createWritingStore(database: AppDatabase): WritingStore {
  async function push(input: PushCommandInput): Promise<PushResult> {
    const parsed = pushCommandSchema.safeParse(input)
    if (!parsed.success) {
      return { status: 'invalid', message: parsed.error.issues[0].message }
    }
    const command = parsed.data
    const hash = requestHash(command)

    try {
      return await database.transaction(async (transaction): Promise<PushResult> => {
        const receipt = await getReceipt(transaction, command.operationId)
        if (receipt) {
          if (receipt.postId !== command.postId || receipt.requestHash !== hash) {
            return { status: 'invalid', message: 'This operation ID belongs to a different request.' }
          }
          if (!receipt.post) {
            return { status: 'conflict', current: null }
          }
          return {
            status: 'success',
            value: {
              post: receipt.post,
              created: command.expectedVersionId === null,
              versionCreated: receipt.versionId !== command.expectedVersionId,
            },
          }
        }

        await transaction.select({ id: posts.id }).from(posts).where(eq(posts.id, command.postId)).for('update')
        const current = await getServerPost(transaction, command.postId)

        if (!current) {
          if (command.expectedVersionId !== null) {
            return { status: 'conflict', current: null }
          }
          const createdPost = await createServerPost(
            transaction,
            command.postId,
            command.content,
            command.visibility ?? 'public',
          )
          await transaction.insert(postWriteReceipts).values({
            operationId: command.operationId,
            postId: createdPost.id,
            requestHash: hash,
            versionId: createdPost.currentVersionId,
            createdAt: createdPost.updatedAt,
          })
          return {
            status: 'success',
            value: { post: createdPost, created: true, versionCreated: true },
          }
        }

        if (current.currentVersionId !== command.expectedVersionId) {
          return { status: 'conflict', current }
        }
        if (
          command.expectedWriteGeneration !== undefined &&
          command.expectedWriteGeneration !== null &&
          current.writeGeneration !== command.expectedWriteGeneration
        ) {
          return { status: 'conflict', current }
        }

        const { post: updated, versionCreated } = await updateServerPost(transaction, current, command.content)
        await transaction.insert(postWriteReceipts).values({
          operationId: command.operationId,
          postId: updated.id,
          requestHash: hash,
          versionId: updated.currentVersionId,
          createdAt: updated.updatedAt,
        })
        return {
          status: 'success',
          value: { post: updated, created: false, versionCreated },
        }
      })
    } catch (error) {
      if (error instanceof InvalidPublicationMediaError) {
        return { status: 'invalid', message: error.message }
      }
      throw error
    }
  }

  async function inspect(input: OperationIdentity): Promise<ReceiptResult> {
    const parsed = operationIdentitySchema.safeParse(input)
    if (!parsed.success) {
      return { status: 'invalid', message: parsed.error.issues[0].message }
    }
    const receipt = await getReceipt(database, parsed.data.operationId)
    if (!receipt) return { status: 'unconfirmed' }
    if (receipt.postId !== parsed.data.postId) {
      return { status: 'invalid', message: 'This operation ID belongs to a different post.' }
    }
    if (!receipt.post) {
      return { status: 'unconfirmed' }
    }
    return {
      status: 'success',
      value: {
        post: receipt.post,
        created: false,
        versionCreated: true,
      },
    }
  }

  return {
    getPost: id => getServerPost(database, id),
    push,
    inspect,
  }
}
