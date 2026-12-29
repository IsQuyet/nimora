import type { MediaAsset } from '@/modules/media/model'
import type { PostVisibility } from './model'

export type AdminMediaReference = {
  postId: string
  title: string
  visibility: PostVisibility
  inCurrentVersion: boolean
  versionCount: number
}

export type AdminMediaItem = {
  asset: MediaAsset
  references: AdminMediaReference[]
}

export type DeleteMediaFeedback =
  | { status: 'success'; id: string }
  | { status: 'error'; message: string; signInRequired?: true }
