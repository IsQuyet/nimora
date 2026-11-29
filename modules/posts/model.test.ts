import { describe, expect, it } from 'vitest'
import { postContentSchema, samePostContent } from './model'

const emptyMeta = { category: '', tags: [] as string[], coverImage: '', customPublishedAt: null }
const content = {
  title: '  中文标题  ',
  description: '\nDescription.\r\n',
  body: '    indented code\r\n\n# 正文\n\n',
  ...emptyMeta,
}

describe('文章内容契约', () => {
  it('保留原始标题、摘要、缩进和换行，并支持元数据字段默认值', () => {
    expect(postContentSchema.parse({ ...content, id: 'another', stage: 'published', updatedAt: 'time' }))
      .toEqual(content)
    expect(postContentSchema.parse({
      ...content,
      category: 'Engineering',
      tags: ['Next.js', 'Tiptap'],
      coverImage: 'https://example.test/cover.webp',
      customPublishedAt: '2026-11-29T10:00:00.000Z',
    })).toEqual({
      ...content,
      category: 'Engineering',
      tags: ['Next.js', 'Tiptap'],
      coverImage: 'https://example.test/cover.webp',
      customPublishedAt: '2026-11-29T10:00:00.000Z',
    })
  })

  it.each([
    null, [], {}, { ...content, body: 123 }, { ...content, description: null },
    { ...content, title: ' \t\n' }, { ...content, coverImage: 'javascript:alert(1)' },
    { ...content, customPublishedAt: 'not-a-date' },
  ])(
    '拒绝不满足文本内容契约的输入 %#', input => {
      expect(postContentSchema.safeParse(input).success).toBe(false)
    },
  )

  it('允许空摘要与空正文，且补齐默认元数据', () => {
    expect(postContentSchema.parse({ title: 'Title', description: '', body: '' }))
      .toEqual({ title: 'Title', description: '', body: '', ...emptyMeta })
  })

  it('内容相等取决于全部内容与元数据字段，保留原文差异', () => {
    expect(samePostContent(content, { ...content })).toBe(true)
    expect(samePostContent(content, { ...content, title: content.title.trim() })).toBe(false)
    expect(samePostContent(content, { ...content, description: '' })).toBe(false)
    expect(samePostContent(content, { ...content, body: content.body.replaceAll('\r\n', '\n') })).toBe(false)
    expect(samePostContent(content, { ...content, category: 'Notes' })).toBe(false)
    expect(samePostContent(content, { ...content, tags: ['a'] })).toBe(false)
  })
})
