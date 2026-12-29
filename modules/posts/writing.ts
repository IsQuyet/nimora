import { z } from 'zod'
import { actionFailureSchema } from '@/modules/auth/failure'
import {
  postContentSchema,
  postIdSchema,
  postVisibilitySchema,
  serverPostSchema,
  versionIdSchema,
  type PostContentInput,
} from './model'

export const operationIdentitySchema = z
  .object({
    postId: postIdSchema,
    operationId: z.uuid(),
  })
  .strict()

export type OperationIdentity = z.infer<typeof operationIdentitySchema>

export const pushCommandSchema = operationIdentitySchema
  .extend({
    /** 新建文章传 null；更新/替换已有文章传入上次确认的当前版本 UUID。 */
    expectedVersionId: versionIdSchema.nullable(),
    /** 乐观并发代次：防止文章经历截断回退后再推送时的 ABA 覆盖。 */
    expectedWriteGeneration: z.number().int().positive().nullable().optional(),
    /** 新建文章默认公开（public），也可指定私有；更新已有文章保留目标原有可见性。 */
    visibility: postVisibilitySchema.optional(),
    content: postContentSchema.strict(),
  })
  .strict()

export type PushCommand = z.infer<typeof pushCommandSchema>
export type PushCommandInput = Omit<PushCommand, 'content'> & { content: PostContentInput }

export const pushAcknowledgementSchema = z
  .object({
    post: serverPostSchema,
    created: z.boolean(),
    versionCreated: z.boolean(),
  })
  .strict()

export type PushAcknowledgement = z.infer<typeof pushAcknowledgementSchema>

const pushSuccessSchema = z
  .object({ status: z.literal('success'), value: pushAcknowledgementSchema })
  .strict()
const pushConflictSchema = z
  .object({ status: z.literal('conflict'), current: serverPostSchema.nullable() })
  .strict()
const pushInvalidSchema = z
  .object({ status: z.literal('invalid'), message: z.string() })
  .strict()
const pushUnconfirmedSchema = z.object({ status: z.literal('unconfirmed') }).strict()

export const pushResultSchema = z.discriminatedUnion('status', [
  pushSuccessSchema,
  pushConflictSchema,
  pushInvalidSchema,
])
export type PushResult = z.infer<typeof pushResultSchema>

export const pushFeedbackSchema = z.discriminatedUnion('status', [
  pushSuccessSchema,
  pushConflictSchema,
  pushInvalidSchema,
  actionFailureSchema,
])
export type PushFeedback = z.infer<typeof pushFeedbackSchema>

export const receiptResultSchema = z.discriminatedUnion('status', [
  pushSuccessSchema,
  pushUnconfirmedSchema,
  pushInvalidSchema,
])
export type ReceiptResult = z.infer<typeof receiptResultSchema>

export const receiptFeedbackSchema = z.discriminatedUnion('status', [
  pushSuccessSchema,
  pushUnconfirmedSchema,
  pushInvalidSchema,
  actionFailureSchema,
])
export type ReceiptFeedback = z.infer<typeof receiptFeedbackSchema>

export const postReadResultSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('success'), value: serverPostSchema.nullable() }).strict(),
  actionFailureSchema,
])
export type PostReadResult = z.infer<typeof postReadResultSchema>

export type WritingStore = {
  getPost(id: string): Promise<z.infer<typeof serverPostSchema> | null>
  push(command: PushCommandInput): Promise<PushResult>
  inspect(operation: OperationIdentity): Promise<ReceiptResult>
}

export type WritingTransport = {
  read(postId: string): Promise<PostReadResult>
  push(command: PushCommand): Promise<PushFeedback>
  inspect(operation: OperationIdentity): Promise<ReceiptFeedback>
}
