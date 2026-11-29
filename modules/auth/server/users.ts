import 'server-only'
import { and, desc, eq } from 'drizzle-orm'
import type { AppDatabase } from '@/lib/server/database'
import type { ManagedUserSummary, UserControlStatus } from '../model'
import { account, user, userControls } from './schema'

export function createUserControlStore(database: AppDatabase) {
  async function listUsers(limit = 100): Promise<ManagedUserSummary[]> {
    const adminGithubId = process.env.ADMIN_GITHUB_ID?.trim() ?? ''
    const safeLimit = Math.min(Math.max(limit, 1), 200)
    const rows = await database
      .select({
        id: user.id,
        name: user.name,
        image: user.image,
        createdAt: user.createdAt,
        githubAccountId: account.accountId,
        status: userControls.status,
        note: userControls.note,
        controlUpdatedAt: userControls.updatedAt,
      })
      .from(user)
      .leftJoin(account, and(eq(account.userId, user.id), eq(account.providerId, 'github')))
      .leftJoin(userControls, eq(userControls.userId, user.id))
      .orderBy(desc(user.createdAt), desc(user.id))
      .limit(safeLimit)

    return rows.map(row => {
      const isAdmin = Boolean(adminGithubId && row.githubAccountId === adminGithubId)
      return {
        id: row.id,
        name: row.name,
        image: row.image ?? null,
        githubAccountId: row.githubAccountId ?? null,
        isAdmin,
        status: isAdmin ? 'active' : (row.status ?? 'active'),
        note: row.note ?? '',
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.controlUpdatedAt ?? row.createdAt.toISOString(),
      }
    })
  }

  async function setUserStatus(
    userId: string,
    input: { status: UserControlStatus; note?: string },
  ): Promise<{ status: 'success'; user: ManagedUserSummary } | { status: 'missing' | 'forbidden' }> {
    const adminGithubId = process.env.ADMIN_GITHUB_ID?.trim() ?? ''
    const [target] = await database
      .select({
        id: user.id,
        name: user.name,
        image: user.image,
        createdAt: user.createdAt,
        githubAccountId: account.accountId,
      })
      .from(user)
      .leftJoin(account, and(eq(account.userId, user.id), eq(account.providerId, 'github')))
      .where(eq(user.id, userId))
      .limit(1)

    if (!target) return { status: 'missing' }
    if (adminGithubId && target.githubAccountId === adminGithubId) {
      return { status: 'forbidden' }
    }

    const now = new Date().toISOString()
    const note = input.note?.trim() ?? ''
    await database
      .insert(userControls)
      .values({
        userId,
        status: input.status,
        note,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: userControls.userId,
        set: {
          status: input.status,
          note,
          updatedAt: now,
        },
      })

    return {
      status: 'success',
      user: {
        id: target.id,
        name: target.name,
        image: target.image ?? null,
        githubAccountId: target.githubAccountId ?? null,
        isAdmin: false,
        status: input.status,
        note,
        createdAt: target.createdAt.toISOString(),
        updatedAt: now,
      },
    }
  }

  return { listUsers, setUserStatus }
}
