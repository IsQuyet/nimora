// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MAX_MARKDOWN_UPLOAD_BYTES } from '../../files'
import { importMarkdownAction } from './import'

const mocks = vi.hoisted(() => ({
  withAdminPostStore: vi.fn(),
  getPost: vi.fn(),
  importPost: vi.fn(),
  createImportedPostOnce: vi.fn(),
  revalidatePostMutation: vi.fn(),
  redirect: vi.fn(),
}))
vi.mock('../admin', () => ({ withAdminPostStore: mocks.withAdminPostStore }))
vi.mock('@/lib/server/revalidate', () => ({ revalidatePostMutation: mocks.revalidatePostMutation }))
vi.mock('next/navigation', async actual => ({
  ...(await actual<typeof import('next/navigation')>()),
  redirect: mocks.redirect,
}))

const newPostId = '264efa5a-5f48-4f4d-bbc3-56021a5f6342'
const targetId = '68767e8c-c86e-4b97-bb15-356c2553f49c'
const versionId = '11111111-1111-4111-8111-111111111111'
const body = '\r\n    indented\r\n\r\nlast line  \r\n'
const source = `---\ntitle: Imported title\n---\n${body}`
const emptyMeta = { date: null, category: '', tags: [] as string[], coverImage: '' }
const post = {
  id: newPostId,
  visibility: 'public' as const,
  currentVersionId: versionId,
  writeGeneration: 1,
  title: 'Imported title',
  body,
  ...emptyMeta,
  createdAt: '2026-11-15T00:00:00Z',
  updatedAt: '2026-11-15T01:00:00Z',
}

function upload(
  file = new File([source], 'not-an-identity.md'),
  identity = newPostId,
  extra?: { visibility?: string; confirmReplace?: boolean },
) {
  const input = new FormData()
  input.append('file', file)
  input.append('newPostId', identity)
  if (extra?.visibility) input.append('visibility', extra.visibility)
  if (extra?.confirmReplace) input.append('confirmReplace', 'true')
  return input
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset()
  mocks.withAdminPostStore.mockImplementation(async operation => ({
    authorized: true,
    value: await operation({
      getPost: mocks.getPost,
      importPost: mocks.importPost,
      createImportedPostOnce: mocks.createImportedPostOnce,
    }),
  }))
  mocks.getPost.mockResolvedValue(null)
  mocks.importPost.mockResolvedValue(post)
  mocks.createImportedPostOnce.mockResolvedValue({ status: 'success', value: post })
  mocks.redirect.mockImplementation(path => {
    throw new Error(`Redirect: ${path}`)
  })
})

describe('Markdown 文件上传入口', () => {
  it.each(['missing', 'multiple', 'text', 'unnamed', 'non-form'])('拒绝%s文件，不执行存储或刷新', async kind => {
    const input = upload()
    if (kind === 'missing') input.delete('file')
    if (kind === 'multiple') input.append('file', new File([source], 'second.md'))
    if (kind === 'text') input.set('file', 'fake-file.md')
    if (kind === 'unnamed') input.set('file', new File([source], ''))
    const result = await importMarkdownAction(
      { status: 'idle' },
      kind === 'non-form' ? { file: input.get('file') } : input,
    )
    expect(result).toMatchObject({ status: 'error', message: expect.stringMatching(/\S/) })
    expect(mocks.createImportedPostOnce).not.toHaveBeenCalled()
    expect(mocks.importPost).not.toHaveBeenCalled()
    expect(mocks.revalidatePostMutation).not.toHaveBeenCalled()
  })

  it.each(['invalid', 'missing', 'duplicate'])('%s导入会话ID在读取文件前被拒绝', async kind => {
    const file = new File([source], 'draft.md')
    const input = upload(file, kind === 'invalid' ? 'not-a-uuid' : newPostId)
    if (kind === 'missing') input.delete('newPostId')
    if (kind === 'duplicate') input.append('newPostId', targetId)
    const read = vi.spyOn(file, 'arrayBuffer')
    expect((await importMarkdownAction({ status: 'idle' }, input)).status).toBe('error')
    expect(read).not.toHaveBeenCalled()
    expect(mocks.createImportedPostOnce).not.toHaveBeenCalled()
    expect(mocks.revalidatePostMutation).not.toHaveBeenCalled()
  })

  it('超过文件字节上限时不调用arrayBuffer', async () => {
    const file = new File([new Uint8Array(MAX_MARKDOWN_UPLOAD_BYTES + 1)], 'large.md')
    const read = vi.spyOn(file, 'arrayBuffer')
    expect(await importMarkdownAction({ status: 'idle' }, upload(file))).toMatchObject({ status: 'error' })
    expect(read).not.toHaveBeenCalled()
    expect(mocks.createImportedPostOnce).not.toHaveBeenCalled()
  })

  it('严格拒绝无效UTF-8，不替换字符或执行写入', async () => {
    const input = upload(new File([new Uint8Array([0xc3, 0x28])], 'invalid-encoding.md'))
    expect(await importMarkdownAction({ status: 'idle' }, input)).toEqual({
      status: 'error',
      message: 'Save the Markdown file with UTF-8 encoding.',
    })
    expect(mocks.createImportedPostOnce).not.toHaveBeenCalled()
    expect(mocks.importPost).not.toHaveBeenCalled()
  })

  it('无文件ID时按所选可见性创建文章，保留正文并刷新对应缓存', async () => {
    await expect(importMarkdownAction({ status: 'idle' }, upload())).rejects.toThrow(
      `Redirect: /admin/posts/${newPostId}`,
    )
    expect(mocks.createImportedPostOnce).toHaveBeenCalledExactlyOnceWith(
      newPostId,
      { title: 'Imported title', body, ...emptyMeta },
      'public',
    )
    expect(mocks.importPost).not.toHaveBeenCalled()
    expect(mocks.revalidatePostMutation).toHaveBeenCalledWith({
      postId: newPostId,
      published: true,
      includeImport: true,
    })
  })

  it('文件内ID命中已有文章时必须显式确认替换，确认后独立更新目标而不覆盖无ID会话', async () => {
    mocks.getPost.mockResolvedValue({ ...post, id: targetId, title: 'Existing live' })
    mocks.importPost.mockResolvedValue({ ...post, id: targetId })
    const file = new File([`---\nid: ${targetId}\ntitle: Imported title\n---\n${body}`], `${newPostId}.md`)

    const needConfirm = await importMarkdownAction({ status: 'idle' }, upload(file))
    expect(needConfirm).toMatchObject({
      status: 'error',
      confirmReplace: { postId: targetId, existingTitle: 'Existing live', existingVisibility: 'public' },
    })
    expect(mocks.importPost).not.toHaveBeenCalled()

    await expect(
      importMarkdownAction({ status: 'idle' }, upload(file, newPostId, { confirmReplace: true })),
    ).rejects.toThrow(`Redirect: /admin/posts/${targetId}`)
    expect(mocks.importPost).toHaveBeenCalledExactlyOnceWith(
      { id: targetId, title: 'Imported title', body, ...emptyMeta },
      'public',
    )
    expect(mocks.createImportedPostOnce).not.toHaveBeenCalled()
  })

  it('同次无ID导入内容冲突给检查链接，不刷新或重建另一篇', async () => {
    mocks.createImportedPostOnce.mockResolvedValue({ status: 'conflict' })
    expect(await importMarkdownAction({ status: 'idle' }, upload())).toMatchObject({
      status: 'error',
      message: expect.stringMatching(/\S/),
      reviewPostId: newPostId,
    })
    expect(mocks.revalidatePostMutation).not.toHaveBeenCalled()
    expect(mocks.redirect).not.toHaveBeenCalled()
  })

  it.each(['open', 'write', 'read'])('%s故障记录原始异常并返回安全反馈，不刷新', async kind => {
    const error = new Error('Private storage detail')
    const input = upload()
    if (kind === 'open') mocks.withAdminPostStore.mockRejectedValue(error)
    if (kind === 'write') mocks.createImportedPostOnce.mockImplementation(() => { throw error })
    if (kind === 'read') {
      const file = input.get('file')
      if (!(file instanceof File)) throw new Error('Invalid test fixture')
      vi.spyOn(file, 'arrayBuffer').mockRejectedValue(error)
    }
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const result = await importMarkdownAction({ status: 'idle' }, input)
    expect(result).toMatchObject({ status: 'error', message: expect.stringMatching(/\S/) })
    expect(JSON.stringify(result)).not.toContain(error.message)
    expect(log).toHaveBeenCalledWith(expect.any(String), error)
    expect(mocks.revalidatePostMutation).not.toHaveBeenCalled()
  })
})
