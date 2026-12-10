import { z } from 'zod'
import { MEDIA_PATH_PREFIX } from '@/lib/routes'

const text = z.string({ error: 'The draft fields must contain text.' })

export function isValidCoverImage(value: string): boolean {
  const trimmed = value.trim()
  if (!trimmed) return true
  if (trimmed.startsWith(MEDIA_PATH_PREFIX)) {
    return z.uuid().safeParse(trimmed.slice(MEDIA_PATH_PREFIX.length)).success
  }
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export const postFieldsSchema = z.object({
  title: text,
  description: text,
  body: text,
  category: text.default(''),
  tags: z.array(text).default([]),
  coverImage: text.default(''),
  customPublishedAt: z.string().nullable().default(null),
}, { error: 'The draft fields must contain text.' })

export const postContentSchema = postFieldsSchema.extend({
  title: text.refine(title => title.trim().length > 0, { error: 'Enter a title.' }),
  coverImage: text.default('').refine(isValidCoverImage, {
    error: 'Enter a valid http(s) URL or /media/ image path.',
  }),
  customPublishedAt: z.string().nullable().default(null).refine(
    value => value === null || z.iso.datetime().safeParse(value).success,
    { error: 'Enter a valid publication date and time.' },
  ),
})

export type PostContent = z.infer<typeof postContentSchema>
export type PostContentInput = z.input<typeof postContentSchema>

export const postContentFields = postContentSchema.keyof().options

export function samePostContent(left: PostContent, right: PostContent) {
  return (
    left.title === right.title &&
    left.description === right.description &&
    left.body === right.body &&
    left.category === right.category &&
    left.coverImage === right.coverImage &&
    left.customPublishedAt === right.customPublishedAt &&
    left.tags.length === right.tags.length &&
    left.tags.every((tag, index) => tag === right.tags[index])
  )
}

export const postIdSchema = z.uuid({ error: 'The post ID must be a UUID.' })
export const revisionIdSchema = z.number().int().positive().max(2_147_483_647)

export const revisionSources = ['create', 'save', 'publish', 'import', 'restore', 'migration'] as const
export const revisionSourceSchema = z.enum(revisionSources)

export type PostRevision = PostContent & {
  id: number
  postId: string
  createdAt: string
  source: z.infer<typeof revisionSourceSchema>
  restoredFromRevisionId: number | null
}

export const draftPostSchema = postContentSchema.extend({
  id: postIdSchema,
  revisionId: revisionIdSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).strict()

export type DraftPost = z.infer<typeof draftPostSchema>

export const publishedPostSchema = postContentSchema.extend({
  id: postIdSchema,
  revisionId: revisionIdSchema,
  publicationId: revisionIdSchema,
  createdAt: z.iso.datetime(),
  publishedAt: z.iso.datetime(),
}).strict()

export type PublishedPost = z.infer<typeof publishedPostSchema>

export type PostPublication = {
  id: number
  postId: string
  revisionId: number
  publishedAt: string
}

export type PostMutationResult<T> =
  | { status: 'success'; value: T }
  | { status: 'missing' }
  | { status: 'conflict' }

export type PublishedPostSummary = Pick<
  PublishedPost,
  'id' | 'title' | 'description' | 'publishedAt' | 'category' | 'tags' | 'coverImage'
>

export type PostLinkRelation = 'mutual' | 'outgoing' | 'incoming'

export type PublishedPostReference = Pick<PublishedPostSummary, 'id' | 'title' | 'publishedAt'>

export type PublishedPostConnection = PublishedPostReference & {
  relation: PostLinkRelation
}

export type PublishedPostReadingFooter = {
  connections: PublishedPostConnection[]
  newer: PublishedPostReference | null
  older: PublishedPostReference | null
}

export const postStatusSchema = z.enum(['draft', 'published', 'modified'])

export type PostSummary = Pick<
  DraftPost,
  'id' | 'title' | 'description' | 'updatedAt' | 'category' | 'tags' | 'coverImage'
> & {
  status: z.infer<typeof postStatusSchema>
}

export const identifiedPostContentSchema = postContentSchema.extend({ id: postIdSchema })
export type ImportPostInput = z.infer<typeof identifiedPostContentSchema>
export type ImportPostSeedInput = z.input<typeof identifiedPostContentSchema>

export type ImportDraftInput = PostContent & {
  id?: string
}
