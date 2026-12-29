import { describe, expect, it } from 'vitest'
import { createMemoryLocalDraftStore } from './local-drafts'
import { MAX_LOCAL_DRAFTS } from './model'

describe('全局本地草稿箱（最多 5 份独立完整文章）', () => {
  it('保存时与服务器文章一视同仁校验标题，满 5 份不自动淘汰并支持显式覆盖', async () => {
    const store = createMemoryLocalDraftStore()

    const untitled = await store.save({
      content: { title: '   ', body: 'No title' },
    })
    expect(untitled.status).toBe('invalid')

    const savedIds: string[] = []
    for (let i = 1; i <= MAX_LOCAL_DRAFTS; i += 1) {
      const res = await store.save({
        content: {
          title: `Draft ${i}`,
          date: '2026-06-15',
          category: 'Notes',
          tags: ['a'],
          coverImage: '',
          body: `Body ${i}`,
        },
      })
      expect(res.status).toBe('saved')
      if (res.status === 'saved') savedIds.push(res.draft.id)
    }

    // 第 6 份拒绝静默淘汰，返回当前 5 份供用户选择
    const full = await store.save({
      content: { title: 'Draft 6', body: 'Overflow' },
    })
    expect(full.status).toBe('full')
    if (full.status === 'full') {
      expect(full.drafts).toHaveLength(MAX_LOCAL_DRAFTS)
    }

    // 显式覆盖指定草稿成功
    const replaced = await store.save({
      replaceDraftId: savedIds[0],
      content: { title: 'Replaced 1', body: 'New body' },
    })
    expect(replaced.status).toBe('saved')
    expect((await store.get(savedIds[0]))?.content.title).toBe('Replaced 1')
    expect(await store.list()).toHaveLength(MAX_LOCAL_DRAFTS)

    // 删除一份后允许新增
    await store.remove(savedIds[1])
    const sixth = await store.save({ content: { title: 'Draft 6', body: 'Now fits' } })
    expect(sixth.status).toBe('saved')
    expect(await store.list()).toHaveLength(MAX_LOCAL_DRAFTS)
  })
})
