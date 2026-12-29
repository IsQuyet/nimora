'use server'

import { revalidatePostMutation } from '@/lib/server/revalidate'
import { postIdSchema, postVisibilitySchema, type PostVisibility } from '../../model'
import { withAdminPostStore } from '../admin'
import { runAdminAction } from './run'

export type SetPostVisibilityResult =
  | { status: 'success'; id: string; visibility: PostVisibility; date: string | null }
  | { status: 'missing' | 'invalid' | 'error'; message: string; signInRequired?: boolean }

export type DeletePostResult =
  | { status: 'success'; id: string }
  | { status: 'missing' | 'invalid' | 'error'; message: string; signInRequired?: boolean }

function revalidatePostPaths(postId: string) {
  revalidatePostMutation({ postId, published: true })
}

export async function setPostVisibilityAction(
  postId: unknown,
  visibility: unknown,
): Promise<SetPostVisibilityResult> {
  return runAdminAction(
    withAdminPostStore,
    {
      unauthorizedMessage: 'Sign in as admin to update article visibility.',
      errorLog: '[posts:lifecycle] Failed to update post visibility:',
      errorMessage: 'Could not update article visibility.',
    },
    async store => {
      const parsedId = postIdSchema.safeParse(postId)
      const parsedVisibility = postVisibilitySchema.safeParse(visibility)
      if (!parsedId.success || !parsedVisibility.success) {
        return { status: 'invalid' as const, message: 'Invalid post ID or visibility.' }
      }
      const outcome = await store.setVisibility(parsedId.data, parsedVisibility.data)
      if (outcome.status === 'missing') {
        return { status: 'missing' as const, message: 'Post not found.' }
      }
      if (outcome.status === 'conflict') {
        return { status: 'error' as const, message: 'Post state changed concurrently. Reload and try again.' }
      }
      revalidatePostPaths(parsedId.data)
      return {
        status: 'success' as const,
        id: outcome.value.id,
        visibility: outcome.value.visibility,
        date: outcome.value.date,
      }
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
