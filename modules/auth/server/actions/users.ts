'use server'

import { revalidatePath } from 'next/cache'
import { routes } from '@/lib/routes'
import { withDatabase } from '@/lib/server/database'
import type { ManagedUserSummary } from '../../model'
import { userControlInputSchema } from '../../model'
import { withAdmin } from '../admin'
import { runAdminAction, type AdminActionError } from '../admin-action'
import { createUserControlStore } from '../users'

export type SetUserControlStatusResult =
  | { status: 'success'; user: ManagedUserSummary }
  | AdminActionError

export async function setUserControlStatusAction(input: unknown): Promise<SetUserControlStatusResult> {
  return runAdminAction(
    operation => withAdmin(() => withDatabase(database => operation(createUserControlStore(database)))),
    {
      unauthorizedMessage: 'Sign in as admin before managing users.',
      errorLog: '[auth:users] Failed to update user status:',
      errorMessage: 'Could not update the user status.',
    },
    async (store: ReturnType<typeof createUserControlStore>) => {
      const parsed = userControlInputSchema.safeParse(input)
      if (!parsed.success) {
        return { status: 'error' as const, message: 'Invalid user control input.' }
      }
      const result = await store.setUserStatus(parsed.data.userId, {
        status: parsed.data.status,
        note: parsed.data.note,
      })
      if (result.status === 'missing') {
        return { status: 'error' as const, message: 'User not found.' }
      }
      if (result.status === 'forbidden') {
        return { status: 'error' as const, message: 'The site admin account cannot be blocked.' }
      }
      if (result.status !== 'success') {
        return { status: 'error' as const, message: 'Could not update the user status.' }
      }
      revalidatePath(routes.admin.settingsAgent)
      return { status: 'success' as const, user: result.user }
    },
  )
}
