'use server'

import { redirect } from 'next/navigation'
import { revalidatePostMutation } from '@/lib/server/revalidate'
import { routes } from '@/lib/routes'
import { postIdSchema, versionIdSchema, type PostVersion, type ServerPost } from '../../model'
import {
  rollbackVersionSchema,
  type PostVersionHistory,
  type RollbackFormState,
} from '../../history'
import { withAdminPostStore } from '../admin'
import { runAdminAction } from './run'

export type VersionDrawerListResult =
  | { status: 'success'; value: PostVersionHistory | null }
  | { status: 'error'; message: string; signInRequired?: true }

export type VersionSnapshotReadResult =
  | { status: 'success'; value: PostVersion }
  | { status: 'error'; message: string; signInRequired?: true }

export type RollbackInlineResult =
  | { status: 'success'; value: ServerPost }
  | { status: 'error'; message: string; signInRequired?: true }

export async function listVersionDrawerAction(id: string): Promise<VersionDrawerListResult> {
  return runAdminAction(
    withAdminPostStore,
    {
      unauthorizedMessage: 'Sign in to view version history.',
      errorLog: '[posts:history] Failed to list post versions:',
      errorMessage: 'Could not load version history. Please try again.',
    },
    async store => {
      const target = postIdSchema.safeParse(id)
      if (!target.success) return { status: 'error' as const, message: 'Invalid post ID.' }
      return { status: 'success' as const, value: await store.getVersionHistory(target.data) }
    },
  )
}

export async function readVersionSnapshotAction(
  id: string,
  versionId: string,
): Promise<VersionSnapshotReadResult> {
  return runAdminAction(
    withAdminPostStore,
    {
      unauthorizedMessage: 'Sign in to read this version.',
      errorLog: '[posts:history] Failed to read version snapshot:',
      errorMessage: 'Could not load the version content. Please try again.',
    },
    async store => {
      const target = postIdSchema.safeParse(id)
      const ver = versionIdSchema.safeParse(versionId)
      if (!target.success || !ver.success) {
        return { status: 'error' as const, message: 'Invalid post or version ID.' }
      }
      const snapshot = await store.getVersion(target.data, ver.data)
      if (!snapshot) return { status: 'error' as const, message: 'This version does not exist.' }
      return { status: 'success' as const, value: snapshot }
    },
  )
}

export async function rollbackVersionInlineAction(
  id: string,
  input: unknown,
): Promise<RollbackInlineResult> {
  return runAdminAction(
    withAdminPostStore,
    {
      unauthorizedMessage: 'Sign in to roll back this article.',
      errorLog: '[posts:history] Failed to roll back post version:',
      errorMessage: 'Could not roll back the version. Please try again.',
    },
    async store => {
      const target = postIdSchema.safeParse(id)
      if (!target.success) return { status: 'error' as const, message: 'Invalid post ID.' }
      const parsed = rollbackVersionSchema.safeParse(input)
      if (!parsed.success) return { status: 'error' as const, message: parsed.error.issues[0].message }
      const { targetVersionId, expectedVersionId, expectedWriteGeneration } = parsed.data
      const rolledBack = await store.rollbackVersion(
        target.data,
        targetVersionId,
        expectedVersionId,
        expectedWriteGeneration,
      )
      if (rolledBack.status === 'missing') {
        return { status: 'error' as const, message: 'This post or target version does not exist.' }
      }
      if (rolledBack.status === 'conflict') {
        return {
          status: 'error' as const,
          message: 'This post changed while you were viewing history. Reload before rolling back.',
        }
      }
      revalidatePostMutation({
        postId: target.data,
        published: rolledBack.value.visibility === 'public',
      })
      return { status: 'success' as const, value: rolledBack.value }
    },
  )
}

export async function rollbackVersionAction(
  id: string,
  input: unknown,
  _state: RollbackFormState,
): Promise<RollbackFormState> {
  void _state
  const result = await rollbackVersionInlineAction(id, input)
  if (result.status === 'error') return result
  redirect(routes.admin.post(id))
}
