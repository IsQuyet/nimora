import {
  postContentSchema,
  postIdSchema,
  type PostMutationResult,
  type PostVisibility,
  type ServerPost,
} from '../model'
import type { PostStore } from './store'
import { parseMarkdownFile, serializeMarkdownFile } from './file-format'

type InvalidFile = { status: 'invalid'; message: string }

export type ConfirmReplaceNeeded = {
  status: 'confirm_replace'
  postId: string
  existingTitle: string
  existingVisibility: PostVisibility
  incomingTitle: string
}

export function decodeMarkdownBytes(bytes: ArrayBuffer | Uint8Array):
  | { success: true; source: string }
  | { success: false; message: string } {
  try {
    return { success: true, source: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) }
  } catch {
    return { success: false, message: 'Save the Markdown file with UTF-8 encoding.' }
  }
}

export async function importPostMarkdown(
  store: Pick<PostStore, 'getPost' | 'importPost' | 'createImportedPostOnce'>,
  source: string,
  newPostId: string,
  options: { confirmReplace?: boolean; visibility?: PostVisibility } = {},
): Promise<PostMutationResult<ServerPost> | ConfirmReplaceNeeded | InvalidFile> {
  const parsed = parseMarkdownFile(source)
  if (!parsed.success) return { status: 'invalid', message: parsed.message }

  if (parsed.data.id !== undefined) {
    const existing = await store.getPost(parsed.data.id)
    if (existing && !options.confirmReplace) {
      return {
        status: 'confirm_replace',
        postId: existing.id,
        existingTitle: existing.title,
        existingVisibility: existing.visibility,
        incomingTitle: parsed.data.title,
      }
    }
    return {
      status: 'success',
      value: await store.importPost({ ...parsed.data, id: parsed.data.id }, options.visibility ?? 'public'),
    }
  }

  const identity = postIdSchema.safeParse(newPostId)
  if (!identity.success) return { status: 'invalid', message: identity.error.issues[0].message }
  return store.createImportedPostOnce(identity.data, parsed.data, options.visibility ?? 'public')
}

export async function exportPostMarkdown(
  store: Pick<PostStore, 'getPost'>,
  id: string,
): Promise<{ status: 'success'; source: string; filename: string } | { status: 'missing' } | InvalidFile> {
  const post = await store.getPost(id)
  if (!post) return { status: 'missing' }
  const identity = postIdSchema.safeParse(post.id)
  const content = postContentSchema.safeParse(post)
  if (!identity.success || !content.success) {
    return {
      status: 'invalid',
      message: 'This post does not satisfy the Markdown file format. Review its ID and content.',
    }
  }
  return {
    status: 'success',
    source: serializeMarkdownFile({ ...content.data, id: identity.data }),
    filename: `${identity.data}.md`,
  }
}
