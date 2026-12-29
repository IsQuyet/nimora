'use server'

import { redirect } from 'next/navigation'
import { revalidatePostMutation } from '@/lib/server/revalidate'
import { routes } from '@/lib/routes'
import { postIdSchema, postVisibilitySchema, type ServerPost } from '../../model'
import { MAX_MARKDOWN_UPLOAD_BYTES, type PostFileFormState } from '../../files'
import { decodeMarkdownBytes, importPostMarkdown } from '../file-exchange'
import { withAdminPostStore } from '../admin'
import { runAdminAction } from './run'

type ImportResult =
  | { status: 'success'; value: ServerPost }
  | Extract<PostFileFormState, { status: 'error' }>

export async function importMarkdownAction(
  _state: PostFileFormState,
  input: unknown,
): Promise<PostFileFormState> {
  const result = await runAdminAction(
    withAdminPostStore,
    {
      unauthorizedMessage: 'Sign in to import Markdown.',
      errorLog: '[posts:import] Failed to import Markdown file:',
      errorMessage: 'Could not import the Markdown file. Please try again.',
    },
    async (store): Promise<ImportResult> => {
      if (!(input instanceof FormData)) {
        return { status: 'error', message: 'Choose exactly one Markdown file.' }
      }
      const files = input.getAll('file')
      const [file] = files
      if (files.length !== 1 || !(file instanceof File) || !file.name) {
        return { status: 'error', message: 'Choose exactly one Markdown file.' }
      }
      const identities = input.getAll('newPostId')
      const identity = postIdSchema.safeParse(identities.length === 1 ? identities[0] : identities)
      if (!identity.success) {
        return { status: 'error', message: identity.error.issues[0].message }
      }
      const visibilityRaw = input.get('visibility')
      const parsedVisibility = visibilityRaw
        ? postVisibilitySchema.safeParse(visibilityRaw)
        : { success: true as const, data: 'public' as const }
      if (!parsedVisibility.success) {
        return { status: 'error', message: 'Invalid article visibility.' }
      }
      const confirmReplace = input.get('confirmReplace') === 'true'

      if (file.size > MAX_MARKDOWN_UPLOAD_BYTES) {
        return {
          status: 'error',
          message: `The Markdown file exceeds the ${MAX_MARKDOWN_UPLOAD_BYTES / 1024 / 1024} MiB limit.`,
        }
      }
      const decoded = decodeMarkdownBytes(await file.arrayBuffer())
      if (!decoded.success) return { status: 'error', message: decoded.message }

      const imported = await importPostMarkdown(store, decoded.source, identity.data, {
        confirmReplace,
        visibility: parsedVisibility.data,
      })
      if (imported.status === 'invalid') return { status: 'error', message: imported.message }
      if (imported.status === 'confirm_replace') {
        return {
          status: 'error',
          message: `An article with this ID already exists ("${imported.existingTitle}", ${imported.existingVisibility}). Confirm to replace it.`,
          confirmReplace: {
            postId: imported.postId,
            existingTitle: imported.existingTitle,
            existingVisibility: imported.existingVisibility,
            incomingTitle: imported.incomingTitle,
          },
        }
      }
      if (imported.status === 'conflict') {
        return {
          status: 'error',
          message:
            'An article already exists for this import attempt with different content. Review the saved article or start a new import.',
          reviewPostId: identity.data,
        }
      }
      if (imported.status === 'missing') {
        return { status: 'error', message: 'This article could not be found. Check the file ID before retrying.' }
      }
      return imported
    },
  )
  if (result.status === 'error') return result

  const id = result.value.id
  revalidatePostMutation({
    postId: id,
    published: result.value.visibility === 'public',
    includeImport: true,
  })
  redirect(routes.admin.post(id))
}
