import { z } from 'zod'
import type { ActionFailure } from '@/modules/auth/failure'
import { versionIdSchema, type PostVersion, type ServerPost } from './model'

export type PostVersionSummary = Pick<PostVersion, 'id' | 'postId' | 'seq' | 'title' | 'date' | 'createdAt'> & {
  /** 正文去空白后的 Unicode 字符数。 */
  charCount: number
}

export type PostVersionHistory = {
  post: ServerPost
  selectedVersion: PostVersion
  /** 工作台显式指定用于对比的基线版本（可选）。 */
  baseVersion?: PostVersion | null
  /** 按 seq 降序排列的保留版本（最多 3 份，首项即当前版本）。 */
  versions: PostVersionSummary[]
}

export type RollbackFormState =
  | { status: 'idle' }
  | ActionFailure

export const rollbackVersionSchema = z
  .object({
    targetVersionId: versionIdSchema,
    expectedVersionId: versionIdSchema,
    expectedWriteGeneration: z.number().int().positive(),
  })
  .strict()

export const versionHistoryQuerySchema = z.object({
  versionId: versionIdSchema.optional(),
  baseVersionId: versionIdSchema.optional(),
})

export type VersionHistoryQuery = z.infer<typeof versionHistoryQuerySchema>
