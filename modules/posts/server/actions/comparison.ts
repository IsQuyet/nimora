'use server'

import { postIdSchema } from '../../model'
import { serverPostReadSchema } from '../../comparison'
import { withAdminPostStore } from '../admin'
import { runAdminAction } from './run'

export async function readServerPostAction(input: unknown) {
  return runAdminAction(
    withAdminPostStore,
    {
      unauthorizedMessage: 'Sign in to compare with the server article.',
      errorLog: '[posts:comparison] Failed to read server post:',
      errorMessage: 'Could not load the server article.',
    },
    async store => {
      const parsed = postIdSchema.safeParse(input)
      if (!parsed.success) {
        return { status: 'error' as const, message: 'Invalid post ID.' }
      }
      const validated = serverPostReadSchema.safeParse({
        status: 'success',
        value: await store.getPost(parsed.data),
      })
      return validated.success
        ? validated.data
        : { status: 'error' as const, message: 'Could not load the server article.' }
    },
  )
}
