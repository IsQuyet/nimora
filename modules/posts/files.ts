import type { ActionFailure } from '@/modules/auth/failure'

export const MAX_MARKDOWN_UPLOAD_BYTES = 5 * 1024 * 1024

export type PostFileFormState =
  | { status: 'idle' }
  | (ActionFailure & {
      reviewPostId?: string
      /** 当导入文件携带已存在的文章 UUID 且尚未确认覆盖时返回目标摘要。 */
      confirmReplace?: {
        postId: string
        existingTitle: string
        existingVisibility: 'public' | 'private'
        incomingTitle: string
      }
    })
