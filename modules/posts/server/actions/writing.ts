'use server'

import { z } from 'zod'
import { withDatabase, type AppDatabase } from '@/lib/server/database'
import { revalidatePostMutation, revalidatePostReadingPage } from '@/lib/server/revalidate'
import { withAdmin } from '@/modules/auth/server/admin'
import type { MermaidSvgMap } from '@/modules/markdown/mermaid-static'
import { postIdSchema, type PostSummary } from '../../model'
import {
  operationIdentitySchema,
  pushCommandSchema,
  type PostReadResult,
  type PushFeedback,
  type ReceiptFeedback,
} from '../../writing'
import { withAdminPostStore, withAdminWritingStore } from '../admin'
import { getPostMermaidSvgs, savePostMermaidSvgs } from '../store'
import { runAdminAction } from './run'

function withAdminPostDatabase<T>(operation: (database: AppDatabase) => Promise<T> | T) {
  return withAdmin(() => withDatabase(operation))
}

export async function pushPostAction(input: unknown): Promise<PushFeedback> {
  return runAdminAction(
    withAdminWritingStore,
    {
      unauthorizedMessage: 'Sign in to push this article.',
      errorLog: '[posts:writing] Failed to push post:',
      errorMessage: 'Could not confirm the push operation. Your input is preserved.',
    },
    async store => {
      const parsed = pushCommandSchema.safeParse(input)
      if (!parsed.success) {
        return { status: 'invalid' as const, message: parsed.error.issues[0].message }
      }
      const command = parsed.data
      const pushed = await store.push(command)
      if (pushed.status === 'success') {
        revalidatePostMutation({
          postId: pushed.value.post.id,
          published: pushed.value.post.visibility === 'public',
        })
      }
      return pushed
    },
  )
}

export async function readPostAction(postId: unknown): Promise<PostReadResult> {
  return runAdminAction(
    withAdminWritingStore,
    {
      unauthorizedMessage: 'Sign in to read this article.',
      errorLog: '[posts:writing] Failed to read post:',
      errorMessage: 'Could not load the server article. Your input is preserved.',
    },
    async store => {
      const parsed = postIdSchema.safeParse(postId)
      if (!parsed.success) return { status: 'error' as const, message: 'Invalid post ID.' }
      return { status: 'success' as const, value: await store.getPost(parsed.data) }
    },
  )
}

export async function listServerPostsAction(): Promise<
  | { status: 'success'; value: PostSummary[] }
  | { status: 'error'; message: string; signInRequired?: boolean }
> {
  return runAdminAction(
    withAdminPostStore,
    {
      unauthorizedMessage: 'Sign in to list articles.',
      errorLog: '[posts:writing] Failed to list server posts:',
      errorMessage: 'Could not load server articles.',
    },
    async store => ({ status: 'success' as const, value: await store.listPosts() }),
  )
}

export async function inspectPushOperationAction(input: unknown): Promise<ReceiptFeedback> {
  return runAdminAction(
    withAdminWritingStore,
    {
      unauthorizedMessage: 'Sign in to check this operation.',
      errorLog: '[posts:writing] Failed to inspect push operation:',
      errorMessage: 'Could not check the operation receipt. Your input is preserved.',
    },
    async store => {
      const parsed = operationIdentitySchema.safeParse(input)
      return parsed.success
        ? await store.inspect(parsed.data)
        : { status: 'invalid' as const, message: parsed.error.issues[0].message }
    },
  )
}

const saveMermaidSvgsInputSchema = z.object({
  postId: postIdSchema,
  svgs: z.record(
    z.string().regex(/^[0-9a-f]{32}$/),
    z.object({
      light: z.string().min(1).max(512 * 1024),
      dark: z.string().min(1).max(512 * 1024),
    }),
  ),
})

export async function savePostMermaidSvgsAction(
  input: unknown,
): Promise<{ status: 'success'; saved: number } | { status: 'error'; message: string; signInRequired?: boolean }> {
  return runAdminAction(
    withAdminPostDatabase,
    {
      unauthorizedMessage: 'Sign in as admin first.',
      errorLog: '[posts:mermaid] Failed to save rendered diagrams:',
      errorMessage: 'Could not save rendered diagrams. Try again.',
    },
    async database => {
      const parsed = saveMermaidSvgsInputSchema.safeParse(input)
      if (!parsed.success) {
        return {
          status: 'error' as const,
          message: parsed.error.issues[0]?.message ?? 'Invalid Mermaid SVG payload.',
        }
      }
      const saved = await savePostMermaidSvgs(database, parsed.data.postId, parsed.data.svgs)
      revalidatePostReadingPage(parsed.data.postId)
      return { status: 'success' as const, saved }
    },
  )
}

export async function readPostMermaidSvgsAction(
  postId: unknown,
): Promise<{ status: 'success'; svgs: MermaidSvgMap } | { status: 'error'; message: string; signInRequired?: boolean }> {
  return runAdminAction(
    withAdminPostDatabase,
    {
      unauthorizedMessage: 'Sign in as admin first.',
      errorLog: '[posts:mermaid] Failed to read rendered diagrams:',
      errorMessage: 'Could not read rendered diagrams. Try again.',
    },
    async database => {
      const parsed = postIdSchema.safeParse(postId)
      if (!parsed.success) {
        return { status: 'error' as const, message: 'Invalid post ID.' }
      }
      const svgs = await getPostMermaidSvgs(database, parsed.data)
      return { status: 'success' as const, svgs }
    },
  )
}
