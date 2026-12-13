import { z } from 'zod'

export const USER_CONTROL_STATUSES = ['active', 'blocked'] as const
export type UserControlStatus = (typeof USER_CONTROL_STATUSES)[number]
export type AuthSecretSource = 'env' | 'file' | 'unset'

export const userControlInputSchema = z.object({
  userId: z.string().trim().min(1),
  status: z.enum(USER_CONTROL_STATUSES),
  note: z.string().trim().max(300).default(''),
}).strict()

export type ViewerSessionShape = {
  session: { id: string }
  user: { id: string; name?: string | null; email?: string | null; image?: string | null }
  isAdmin?: boolean
  blocked?: boolean
}

export function isAdminViewer(data: ViewerSessionShape | null | undefined): boolean {
  return Boolean(data?.isAdmin)
}

export function isBlockedViewer(data: ViewerSessionShape | null | undefined): boolean {
  return Boolean(data?.blocked)
}

export type ManagedUserSummary = {
  id: string
  name: string
  image: string | null
  githubAccountId: string | null
  isAdmin: boolean
  status: UserControlStatus
  note: string
  createdAt: string
  updatedAt: string
}

export const ipBlockInputSchema = z.object({
  ip: z.string().trim().min(1).max(64),
  reason: z.string().trim().max(200).default(''),
}).strict()

export type BlockedIpSummary = {
  ip: string
  reason: string
  createdAt: string
}

export const CLIENT_IP_PROXY_MODES = ['off', 'standard', 'header'] as const
export type ClientIpProxyMode = (typeof CLIENT_IP_PROXY_MODES)[number]

export const CLIENT_IP_PROXY_HEADER_PATTERN = /^[a-z0-9-]+$/

export type ClientIpProxySettings = {
  mode: ClientIpProxyMode
  customHeader: string
  updatedAt: string
}

export const DEFAULT_CLIENT_IP_PROXY_SETTINGS: ClientIpProxySettings = {
  mode: 'off',
  customHeader: '',
  updatedAt: '',
}

export const clientIpProxyInputSchema = z.object({
  mode: z.enum(CLIENT_IP_PROXY_MODES),
  customHeader: z.string().trim().toLowerCase().max(64).default(''),
}).strict().superRefine((value, ctx) => {
  if (value.mode === 'header') {
    if (!value.customHeader || !CLIENT_IP_PROXY_HEADER_PATTERN.test(value.customHeader)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customHeader'],
        message: 'invalid_header',
      })
    }
  }
})
