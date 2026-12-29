import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { applyAgentProposalToEditor } from '@/lib/writing-context-bridge'
import { createMemoryLocalDraftStore } from '../local-drafts'
import { MAX_LOCAL_DRAFTS, type ServerPost } from '../model'
import { PostEditor } from './post-editor'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  pushPostAction: vi.fn(),
  listServerPostsAction: vi.fn(),
  readPostAction: vi.fn(),
  savePostMermaidSvgsAction: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, replace: mocks.replace, refresh: mocks.refresh }),
}))

vi.mock('../server/actions/writing', () => ({
  pushPostAction: mocks.pushPostAction,
  listServerPostsAction: mocks.listServerPostsAction,
  readPostAction: mocks.readPostAction,
  savePostMermaidSvgsAction: mocks.savePostMermaidSvgsAction,
}))

vi.mock('@/modules/markdown/ui/editor', () => ({
  MarkdownEditor: ({
    value,
    editable,
    onChange,
  }: {
    value: string
    editable?: boolean
    onChange: (next: string) => void
  }) => (
    <textarea
      aria-label="Visual body"
      readOnly={editable === false}
      value={value}
      onChange={event => onChange(event.target.value)}
    />
  ),
}))

vi.mock('@/modules/markdown/ui/preview-loader', () => ({
  MarkdownPreviewLoader: ({ source }: { source: string }) => <div>{source}</div>,
}))

vi.mock('./admin-post-source-editor', () => ({
  AdminPostSourceEditor: ({
    value,
    onChange,
  }: {
    value: string
    onChange: (next: string) => void
  }) => (
    <textarea
      aria-label="Source body"
      value={value}
      onChange={event => onChange(event.target.value)}
    />
  ),
}))

const POST_ID = '264efa5a-5f48-4f4d-bbc3-56021a5f6342'
const VERSION_1 = '11111111-1111-4111-8111-111111111111'
const VERSION_2 = '22222222-2222-4222-8222-222222222222'

const existingPost: ServerPost = {
  id: POST_ID,
  visibility: 'public',
  currentVersionId: VERSION_1,
  writeGeneration: 1,
  title: 'Original title',
  date: '2026-06-15',
  category: 'Notes',
  tags: ['design'],
  coverImage: '',
  body: 'Original body.',
  createdAt: '2026-06-15T00:00:00.000Z',
  updatedAt: '2026-06-15T00:00:00.000Z',
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.listServerPostsAction.mockResolvedValue({
    status: 'success',
    value: [
      {
        id: POST_ID,
        title: existingPost.title,
        excerpt: 'Original body.',
        date: existingPost.date,
        category: existingPost.category,
        tags: existingPost.tags,
        coverImage: '',
        visibility: 'public',
        currentVersionId: VERSION_1,
        versionCount: 1,
        updatedAt: existingPost.updatedAt,
      },
    ],
  })
  mocks.readPostAction.mockResolvedValue({ status: 'success', value: existingPost })
  mocks.pushPostAction.mockResolvedValue({
    status: 'success',
    value: {
      post: { ...existingPost, currentVersionId: VERSION_2, writeGeneration: 2, body: 'Edited body.' },
      created: false,
      versionCreated: true,
    },
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('文章编辑器（独立本地草稿箱与显式 Push）', () => {
  it('主动保存本地草稿不触发服务器请求；满 5 份时弹窗要求用户选择覆盖而非自动淘汰', async () => {
    const draftStore = createMemoryLocalDraftStore()
    for (let i = 1; i <= MAX_LOCAL_DRAFTS; i += 1) {
      await draftStore.save({ content: { title: `Slot ${i}`, body: `Body ${i}` } })
    }

    render(<PostEditor postId={null} initial={null} localDraftStore={draftStore} />)
    fireEvent.click(screen.getByRole('button', { name: 'Metadata' }))
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'New Draft Title' } })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    fireEvent.change(screen.getByLabelText('Source body'), { target: { value: 'New unsaved body' } })

    // 触发 Ctrl+S 保存本地草稿 -> 满 5 份弹窗
    fireEvent.keyDown(window, { key: 's', ctrlKey: true })
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Local draft box is full (5 / 5)')).toBeDefined()
    expect(mocks.pushPostAction).not.toHaveBeenCalled()

    // 选择覆盖 Slot 1
    const replaceButtons = within(dialog).getAllByRole('button', { name: 'Overwrite' })
    fireEvent.click(replaceButtons[0])
    await waitFor(async () => {
      const drafts = await draftStore.list()
      expect(drafts.some(d => d.content.body === 'New unsaved body')).toBe(true)
    })
    expect(mocks.pushPostAction).not.toHaveBeenCalled()
  })

  it('显式 Push 展示公开替换警示与正文差异，确认后携带版本基线和写代次提交', async () => {
    const draftStore = createMemoryLocalDraftStore()
    render(<PostEditor postId={POST_ID} initial={existingPost} localDraftStore={draftStore} />)

    fireEvent.change(screen.getByLabelText('Source body'), { target: { value: 'Edited body.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Push' }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/This target article is currently PUBLIC/)).toBeDefined()

    const pushBtns = within(dialog).getAllByRole('button', { name: 'Push' })
    fireEvent.click(pushBtns[pushBtns.length - 1])

    await waitFor(() => expect(mocks.pushPostAction).toHaveBeenCalledTimes(1))
    expect(mocks.pushPostAction.mock.calls[0][0]).toMatchObject({
      postId: POST_ID,
      expectedVersionId: VERSION_1,
      expectedWriteGeneration: 1,
      content: expect.objectContaining({ title: 'Original title', body: 'Edited body.' }),
    })
  })

  it('就地编辑有未保存修改时退出给出三选一，并可接收批准的 AI 改稿落入编辑区而不自动 Push', async () => {
    const draftStore = createMemoryLocalDraftStore()
    const onExitInline = vi.fn()
    render(
      <PostEditor
        postId={POST_ID}
        surface="inline"
        editing
        initial={existingPost}
        localDraftStore={draftStore}
        onExitInline={onExitInline}
      />,
    )

    // 接收 AI 改稿提案事件 -> 仅更新当前编辑区，绝不调用 pushPostAction
    act(() => {
      applyAgentProposalToEditor({
        postId: POST_ID,
        title: 'AI Polished Title',
        body: 'AI proposed body.',
      })
    })
    expect((screen.getByLabelText('Visual body') as HTMLTextAreaElement).value).toBe('AI proposed body.')
    expect(mocks.pushPostAction).not.toHaveBeenCalled()

    // 主动退出 -> 弹出三选一确认（保存为本地草稿并退出 / 放弃修改并退出 / 继续编辑）
    fireEvent.click(screen.getByRole('button', { name: 'Exit editing' }))
    const alertDialog = await screen.findByRole('alertdialog')
    expect(within(alertDialog).getByRole('button', { name: 'Save draft & exit' })).toBeDefined()
    expect(within(alertDialog).getByRole('button', { name: 'Discard changes' })).toBeDefined()

    fireEvent.click(within(alertDialog).getByRole('button', { name: 'Discard changes' }))
    expect(onExitInline).toHaveBeenCalledTimes(1)
    expect(await draftStore.list()).toHaveLength(0)
  })
})
