'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { withAdminPostStore } from '../admin'
import { postIdSchema, revisionIdSchema, type PostRevision } from '../../model'
import { restoreRevisionSchema, type PostRevisionHistory, type RestoreFormState } from '../../history'
import { routes } from '@/lib/routes'
import { runAdminAction } from './run'

export type RevisionDrawerListResult =
  | { status: 'success'; value: PostRevisionHistory | null }
  | { status: 'error'; message: string; signInRequired?: boolean }

export type RevisionSnapshotReadResult =
  | { status: 'success'; value: PostRevision }
  | { status: 'error'; message: string; signInRequired?: boolean }

export async function listRevisionDrawerAction(id: string): Promise<RevisionDrawerListResult> {
  return runAdminAction(withAdminPostStore, {
    unauthorizedMessage: 'Sign in to view revision history.',
    errorLog: '[posts:history] Failed to list draft revisions:',
    errorMessage: 'Could not load revision history. Please try again.',
  }, async store => {
    const target = postIdSchema.safeParse(id)
    if (!target.success) return { status: 'error' as const, message: 'Invalid post ID.' }
    return { status: 'success' as const, value: await store.getRevisionHistory(target.data, { page: 1 }) }
  })
}

export async function readRevisionSnapshotAction(id: string, revisionId: number): Promise<RevisionSnapshotReadResult> {
  return runAdminAction(withAdminPostStore, {
    unauthorizedMessage: 'Sign in to read this revision.',
    errorLog: '[posts:history] Failed to read revision snapshot:',
    errorMessage: 'Could not load the revision content. Please try again.',
  }, async store => {
    const target = postIdSchema.safeParse(id)
    const rev = revisionIdSchema.safeParse(revisionId)
    if (!target.success || !rev.success) return { status: 'error' as const, message: 'Invalid post or revision ID.' }
    const snapshot = await store.getRevision(target.data, rev.data)
    if (!snapshot) return { status: 'error' as const, message: 'This revision does not exist.' }
    return { status: 'success' as const, value: snapshot }
  })
}

export async function restoreRevisionAction(
  id: string,
  input: unknown,
  _state: RestoreFormState,
): Promise<RestoreFormState> {
  void _state
  const result = await runAdminAction(withAdminPostStore, {
    unauthorizedMessage: 'Sign in to restore this revision.',
    errorLog: '[posts:history] Failed to restore draft revision:',
    errorMessage: 'Could not restore the revision. Please try again.',
  }, async store => {
    const target = postIdSchema.safeParse(id)
    if (!target.success) return { status: 'error' as const, message: 'Invalid post ID.' }
    const parsed = restoreRevisionSchema.safeParse(input)
    if (!parsed.success) return { status: 'error' as const, message: parsed.error.issues[0].message }
    const { revisionId, expectedRevisionId } = parsed.data
    const restored = await store.restoreRevision(target.data, revisionId, expectedRevisionId)
    if (restored.status === 'missing') return { status: 'error' as const, message: 'This draft or revision does not exist.' }
    if (restored.status === 'conflict') {
      return { status: 'error' as const, message: 'This draft changed while you were viewing history. Reload the history page before restoring.' }
    }
    return restored
  })
  if (result.status === 'error') return result

  revalidatePath(routes.admin.home)
  revalidatePath(routes.admin.posts)
  revalidatePath(routes.admin.post(id))
  revalidatePath(routes.admin.postHistory(id))
  redirect(routes.admin.post(id))
}
