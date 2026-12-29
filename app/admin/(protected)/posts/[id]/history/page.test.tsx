import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PostVersionHistory, PostVersionSummary } from '@/modules/posts/history'
import { formatShortVersionId, type PostVersion } from '@/modules/posts/model'
import { countBodyCharacters } from '@/lib/text-diff'
import VersionHistoryPage from './page'

const mocks = vi.hoisted(() => ({
  getAdminVersionHistory: vi.fn(),
  rollbackVersionAction: vi.fn(),
  getSiteShell: vi.fn(),
}))
vi.mock('@/modules/posts/server/admin', () => ({ getAdminVersionHistory: mocks.getAdminVersionHistory }))
vi.mock('@/modules/posts/server/actions/history', () => ({ rollbackVersionAction: mocks.rollbackVersionAction }))
vi.mock('@/modules/site/server/site', () => ({ getSiteShell: mocks.getSiteShell }))

const id = '264efa5a-5f48-4f4d-bbc3-56021a5f6342'
const v3Id = '33333333-3333-4333-8333-333333333333'
const v2Id = '22222222-2222-4222-8222-222222222222'
const v1Id = '11111111-1111-4111-8111-111111111111'

function createHistory(): PostVersionHistory {
  const meta = { category: '', tags: [] as string[], coverImage: '', date: '2026-06-15' }
  const v3: PostVersion = {
    id: v3Id,
    postId: id,
    seq: 3,
    title: 'Current title',
    body: 'CURRENT_BODY_TEXT',
    ...meta,
    createdAt: '2026-11-15T01:00:00.000Z',
  }
  const v2: PostVersion = {
    id: v2Id,
    postId: id,
    seq: 2,
    title: 'Selected title',
    body: '# Selected snapshot\n\n| Name | Value |\n| --- | --- |\n| Selected | 1 |',
    ...meta,
    createdAt: '2026-11-14T01:00:00.000Z',
  }
  const v1: PostVersion = {
    id: v1Id,
    postId: id,
    seq: 1,
    title: 'Initial title',
    body: 'INITIAL_BODY_TEXT',
    ...meta,
    createdAt: '2026-11-13T01:00:00.000Z',
  }
  const toSummary = (version: PostVersion): PostVersionSummary => ({
    id: version.id,
    postId: version.postId,
    seq: version.seq,
    title: version.title,
    date: version.date,
    createdAt: version.createdAt,
    charCount: countBodyCharacters(version.body),
  })
  return {
    post: {
      id,
      visibility: 'public',
      currentVersionId: v3.id,
      writeGeneration: 4,
      title: v3.title,
      date: v3.date,
      body: v3.body,
      category: v3.category,
      tags: v3.tags,
      coverImage: v3.coverImage,
      createdAt: '2026-11-01T00:00:00.000Z',
      updatedAt: v3.createdAt,
    },
    selectedVersion: v2,
    baseVersion: null,
    versions: [v3, v2, v1].map(toSummary),
  }
}

beforeAll(async () => {
  await import('@/modules/markdown/ui/preview')
})

beforeEach(() => {
  mocks.getAdminVersionHistory.mockReset()
  mocks.getAdminVersionHistory.mockResolvedValue(createHistory())
  mocks.rollbackVersionAction.mockReset()
  mocks.rollbackVersionAction.mockResolvedValue({ status: 'error', message: 'Rollback result in test.' })
  mocks.getSiteShell.mockResolvedValue({
    preferences: {
      defaultLocale: 'en',
      editorDiffGutter: true,
      diffDefaultView: 'rendered',
      diffFoldUnchanged: true,
      accent: { mode: 'neutral' },
    },
  })
})

async function renderHistory(query: Record<string, string | string[] | undefined> = {}) {
  const result = render(
    await VersionHistoryPage({
      params: Promise.resolve({ id }),
      searchParams: Promise.resolve(query),
    }),
  )
  await waitFor(() => {
    expect(screen.queryByText('Loading preview…')).toBeNull()
    expect(screen.queryByText('Rendering preview…')).toBeNull()
  })
  return result
}

describe('管理员版本历史页', () => {
  it('权限检查失败时不渲染历史', async () => {
    const denied = new Error('Redirect to sign-in')
    mocks.getAdminVersionHistory.mockRejectedValue(denied)
    await expect(
      VersionHistoryPage({
        params: Promise.resolve({ id }),
        searchParams: Promise.resolve({}),
      }),
    ).rejects.toBe(denied)
  })

  it('查询不到文章或版本时返回 404', async () => {
    mocks.getAdminVersionHistory.mockResolvedValue(null)
    await expect(
      VersionHistoryPage({
        params: Promise.resolve({ id }),
        searchParams: Promise.resolve({ versionId: v1Id }),
      }),
    ).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' })
  })

  it('按倒序展示最多 3 份版本及 Git 短标识，并默认按站点偏好以渲染对比展示', async () => {
    await renderHistory({ versionId: v2Id })
    const list = screen.getByRole('list', { name: 'Revisions' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(3)
    expect(items.map(item => within(item).getAllByRole('link')[0].textContent)).toEqual([
      'Current title',
      'Selected title',
      'Initial title',
    ])
    expect(within(items[0]).getByText(formatShortVersionId(v3Id, [v3Id, v2Id, v1Id]))).toBeDefined()
    expect(within(items[1]).getByRole('link', { name: 'Selected title' }).getAttribute('aria-current')).toBe('true')
  })

  it('支持切换任意历史版本作为基线并在确认后执行截断式回退', async () => {
    const history = createHistory()
    mocks.getAdminVersionHistory.mockResolvedValue({
      ...history,
      baseVersion: {
        id: v1Id,
        postId: id,
        seq: 1,
        title: 'Initial title',
        date: '2026-06-15',
        body: 'INITIAL_BODY_TEXT',
        category: '',
        tags: [],
        coverImage: '',
        createdAt: '2026-11-13T01:00:00.000Z',
      },
    })
    await renderHistory({ versionId: v2Id, baseVersionId: v1Id })

    fireEvent.click(screen.getByRole('button', { name: 'Roll back to this version' }))
    const confirmButtons = screen.getAllByRole('button', { name: 'Roll back to this version' })
    fireEvent.click(confirmButtons[confirmButtons.length - 1])

    expect((await screen.findByRole('alert')).textContent).toBe('Rollback result in test.')
    expect(mocks.rollbackVersionAction).toHaveBeenCalledTimes(1)
    expect(mocks.rollbackVersionAction.mock.calls[0].slice(0, 3)).toEqual([
      id,
      {
        targetVersionId: v2Id,
        expectedVersionId: v3Id,
        expectedWriteGeneration: 4,
      },
      { status: 'idle' },
    ])
  })
})
