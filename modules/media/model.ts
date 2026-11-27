import { z } from 'zod'
import { routes } from '@/lib/routes'

export const mediaIdSchema = z.uuid({ error: 'The media ID must be a UUID.' })

export const MAX_MEDIA_UPLOAD_BYTES = 10 * 1024 * 1024
export const MAX_MEDIA_IMAGE_PIXELS = 40_000_000

export const mediaImageFormats = [
  { format: 'jpeg', mediaType: 'image/jpeg', extension: 'jpg' },
  { format: 'png', mediaType: 'image/png', extension: 'png' },
  { format: 'gif', mediaType: 'image/gif', extension: 'gif' },
  { format: 'webp', mediaType: 'image/webp', extension: 'webp' },
] as const

export const mediaTypeSchema = z.enum(mediaImageFormats.map(format => format.mediaType))
export const mediaStateSchema = z.enum(['pending', 'ready'])
export type MediaType = z.infer<typeof mediaTypeSchema>

const mediaAssetFieldsSchema = z.object({
  id: mediaIdSchema,
  originalName: z.string().min(1).max(200),
  mediaType: mediaTypeSchema,
  byteSize: z.number().int().positive().max(MAX_MEDIA_UPLOAD_BYTES),
  width: z.number().int().positive().safe(),
  height: z.number().int().positive().safe(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  state: mediaStateSchema,
  createdAt: z.iso.datetime(),
}).strict()

export const mediaAssetSchema = mediaAssetFieldsSchema.superRefine((asset, context) => {
  if (asset.width * asset.height > MAX_MEDIA_IMAGE_PIXELS) {
    context.addIssue({ code: 'custom', path: ['width'], message: 'The image dimensions exceed the pixel limit.' })
  }
})

export type MediaAsset = z.infer<typeof mediaAssetSchema>

export function mediaMarkdownUrl(id: string) {
  return routes.media(mediaIdSchema.parse(id))
}

export function formatMarkdownImage(id: string, originalName: string) {
  const base = originalName.split(/[\\/]/).at(-1)?.replace(/\.[^.]*$/, '').trim() ?? ''
  const alt = base.replace(/[\\[\]]/g, character => `\\${character}`)
  return `![${alt}](${mediaMarkdownUrl(id)})`
}

export const mediaUploadResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('success'),
    media: mediaAssetFieldsSchema.pick({ id: true, originalName: true, mediaType: true, width: true, height: true })
      .extend({ url: z.string() }).strict().superRefine((media, context) => {
        if (media.url !== mediaMarkdownUrl(media.id)) {
          context.addIssue({ code: 'custom', path: ['url'], message: 'The media URL does not match its identity.' })
        }
      }),
  }).strict(),
  z.object({ status: z.literal('error'), message: z.string() }).strict(),
])

export type MediaUploadResponse = z.infer<typeof mediaUploadResponseSchema>

export const MEDIA_STORAGE_MODES = ['local', 's3'] as const
export type MediaStorageMode = (typeof MEDIA_STORAGE_MODES)[number]

function isValidOptionalHttpUrl(value: string) {
  if (!value) return true
  try {
    const parsed = new URL(value)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export const mediaStorageSettingsInputSchema = z.object({
  mode: z.enum(MEDIA_STORAGE_MODES),
  bucket: z.string().trim().max(120).default(''),
  region: z.string().trim().max(64).default('auto'),
  endpoint: z
    .string()
    .trim()
    .max(500)
    .default('')
    .refine(isValidOptionalHttpUrl, { error: 'Endpoint 必须是合法的 http:// 或 https:// 地址。' }),
  accessKeyId: z.string().trim().max(200).default(''),
  secretAccessKey: z.string().trim().max(500).optional(),
  keyPrefix: z.string().trim().max(120).default('media'),
  forcePathStyle: z.boolean().default(false),
}).superRefine((value, context) => {
  if (value.mode === 's3') {
    if (!value.bucket) {
      context.addIssue({ code: 'custom', path: ['bucket'], message: '请填写存储桶名称（Bucket）。' })
    }
    if (!value.accessKeyId) {
      context.addIssue({ code: 'custom', path: ['accessKeyId'], message: '请填写 Access Key ID。' })
    }
  }
})

export type MediaStorageSettingsInput = z.infer<typeof mediaStorageSettingsInputSchema>

export type MediaStorageSettingsView = {
  deployMode: 'self-hosted' | 'serverless'
  hasPersistentDisk: boolean
  encryptionReady: boolean
  activeMode: MediaStorageMode | 'unconfigured'
  mode: MediaStorageMode
  bucket: string
  region: string
  endpoint: string
  accessKeyId: string
  hasSecretAccessKey: boolean
  secretAccessKeyMask: string
  keyPrefix: string
  forcePathStyle: boolean
  updatedAt: string | null
}
