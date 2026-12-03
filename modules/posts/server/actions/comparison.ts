'use server'

import { postIdSchema } from '../../model'
import { withAdminPostStore } from '../admin'
import { publishedPostReadSchema } from '../../comparison'
import { runAdminAction } from './run'

export async function readPublishedPostAction(input: unknown) {
  return runAdminAction(withAdminPostStore, {
    unauthorizedMessage: 'Sign in to compare with the published version.',
    errorLog: '[posts:comparison] Failed to read published post:',
    errorMessage: 'Could not load the published version.',
  }, async store => {
    const parsed = postIdSchema.safeParse(input)
    if (!parsed.success) {
      return { status: 'error' as const, message: 'Invalid post ID.' }
    }
    const validated = publishedPostReadSchema.safeParse({
      status: 'success',
      value: await store.getPublishedPost(parsed.data),
    })
    return validated.success
      ? validated.data
      : { status: 'error' as const, message: 'Could not load the published version.' }
  })
}
