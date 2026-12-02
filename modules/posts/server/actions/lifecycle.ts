'use server'

import { revalidatePath } from 'next/cache'
import { routes } from '@/lib/routes'
import { postIdSchema } from '../../model'
import { withAdminPostStore } from '../admin'
import { runAdminAction } from './run'

export type UnpublishPostResult =
  | { status: 'success'; id: string }
  | { status: 'not_published' | 'missing' | 'invalid' | 'error'; message: string; signInRequired?: boolean }

export type DeletePostResult =
  | { status: 'success'; id: string }
  | { status: 'missing' | 'invalid' | 'error'; message: string; signInRequired?: boolean }

function revalidatePostPaths(postId: string) {
  revalidatePath(routes.home)
  revalidatePath(routes.blog)
  revalidatePath(routes.post(postId))
  revalidatePath('/sitemap.xml')
  revalidatePath(routes.admin.home)
  revalidatePath(routes.admin.posts)
  revalidatePath(routes.admin.post(postId))
  revalidatePath(routes.admin.postHistory(postId))
  revalidatePath(routes.admin.media)
}

export async function unpublishPostAction(postId: unknown): Promise<UnpublishPostResult> {
  return runAdminAction(
    withAdminPostStore,
    {
      unauthorizedMessage: 'Sign in as admin to unpublish this post.',
      errorLog: '[posts:lifecycle] Failed to unpublish post:',
      errorMessage: 'Could not unpublish this post.',
    },
    async store => {
      const parsed = postIdSchema.safeParse(postId)
      if (!parsed.success) return { status: 'invalid' as const, message: 'Invalid post ID.' }
      const outcome = await store.unpublishPost(parsed.data)
      if (outcome === 'missing') {
        return { status: 'missing' as const, message: 'Post not found.' }
      }
      if (outcome === 'not_published') {
        return { status: 'not_published' as const, message: 'This post is not currently published.' }
      }
      revalidatePostPaths(parsed.data)
      return { status: 'success' as const, id: parsed.data }
    },
  )
}

export async function deletePostAction(postId: unknown): Promise<DeletePostResult> {
  return runAdminAction(
    withAdminPostStore,
    {
      unauthorizedMessage: 'Sign in as admin to delete this post.',
      errorLog: '[posts:lifecycle] Failed to delete post:',
      errorMessage: 'Could not delete this post.',
    },
    async store => {
      const parsed = postIdSchema.safeParse(postId)
      if (!parsed.success) return { status: 'invalid' as const, message: 'Invalid post ID.' }
      const deleted = await store.deletePost(parsed.data)
      if (!deleted) {
        return { status: 'missing' as const, message: 'Post not found.' }
      }
      revalidatePostPaths(parsed.data)
      return { status: 'success' as const, id: parsed.data }
    },
  )
}
