'use server'

import type { AppDatabase } from '@/lib/server/database'
import { revalidateMediaMutation } from '@/lib/server/revalidate'
import { runAdminAction } from '@/modules/auth/server/admin-action'
import type { MediaStorage } from '@/modules/media/server/storage'
import type { DeleteMediaFeedback } from '../../model'
import { deleteSiteAdminMedia, withAdminSiteMediaDatabase } from '../media-admin'

export type { DeleteMediaFeedback }

type MediaAdminContext = { database: AppDatabase; storage: MediaStorage }

export async function deleteMediaAssetAction(id: unknown): Promise<DeleteMediaFeedback> {
  return runAdminAction<MediaAdminContext, DeleteMediaFeedback>(
    operation => withAdminSiteMediaDatabase((database, storage) => operation({ database, storage })),
    {
      unauthorizedMessage: 'Sign in to manage media.',
      errorLog: '[site:media] Failed to delete media asset:',
      errorMessage: 'Could not delete the media file. Please try again.',
    },
    async ({ database, storage }) => {
      const deleted = await deleteSiteAdminMedia(database, storage, id)
      if (deleted.status === 'invalid' || deleted.status === 'referenced') {
        return { status: 'error' as const, message: deleted.message }
      }
      if (deleted.status === 'missing') {
        return { status: 'error' as const, message: 'This media asset no longer exists.' }
      }
      revalidateMediaMutation()
      return deleted
    },
  )
}
