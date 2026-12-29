import { z } from 'zod'
import { actionFailureSchema } from '@/modules/auth/failure'
import { serverPostSchema } from './model'

export const serverPostReadSchema = z.discriminatedUnion('status', [
  z
    .object({
      status: z.literal('success'),
      value: serverPostSchema.nullable(),
    })
    .strict(),
  actionFailureSchema,
])

export type ServerPostRead = z.infer<typeof serverPostReadSchema>
