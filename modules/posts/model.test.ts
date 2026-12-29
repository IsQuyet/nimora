import { describe, expect, it } from 'vitest'
import {
  articleDateSchema,
  derivePostExcerpt,
  formatShortVersionId,
  normalizeArticleDate,
  postContentSchema,
  samePostContent,
} from './model'

describe('统一文章内容模型', () => {
  it('校验纯日期 YYYY-MM-DD 并拒绝不存在的日历日期', () => {
    expect(articleDateSchema.safeParse('2026-06-15').success).toBe(true)
    expect(articleDateSchema.safeParse('2026-02-30').success).toBe(false)
    expect(articleDateSchema.safeParse('2026-06-15T10:00:00Z').success).toBe(false)
    expect(normalizeArticleDate('2026-06-15T10:00:00.000Z')).toBe('2026-06-15')
    expect(normalizeArticleDate(new Date('2026-06-15T00:00:00Z'))).toBe('2026-06-15')
  })

  it('校验作者内容 5 个元数据字段并规范默认值', () => {
    const parsed = postContentSchema.parse({
      title: 'Hello',
      body: 'Body text',
    })
    expect(parsed).toEqual({
      title: 'Hello',
      date: null,
      category: '',
      tags: [],
      coverImage: '',
      body: 'Body text',
    })
    expect(samePostContent(parsed, { ...parsed, tags: [] })).toBe(true)
    expect(samePostContent(parsed, { ...parsed, date: '2026-06-15' })).toBe(false)
  })

  it('从 Markdown 正文派生纯文本摘要并剔除语法标记、代码块与脚注定义', () => {
    const body = [
      '> [!NOTE]',
      '> 这是**第一段**说明，带 [链接](/blog/1) 与注释[^1]。',
      '',
      '```ts',
      'const hidden = 42',
      '```',
      '',
      '[^1]: 脚注定义不应混入摘要。',
    ].join('\n')

    const excerpt = derivePostExcerpt(body, 120)
    expect(excerpt).toBe('这是第一段说明，带 链接 与注释。')
    expect(excerpt).not.toContain('hidden')
    expect(excerpt).not.toContain('脚注定义')
  })

  it('生成类似 Git 的短版本标识并在同组冲突时自动延长', () => {
    const a = 'a8f29c10-1111-4111-8111-111111111111'
    const b = 'a8f29c19-2222-4222-8222-222222222222'
    const c = '3bc7e520-3333-4333-8333-333333333333'

    expect(formatShortVersionId(c, [a, b, c])).toBe('3bc7e52')
    expect(formatShortVersionId(a, [a, b, c])).toBe('a8f29c10')
    expect(formatShortVersionId(b, [a, b, c])).toBe('a8f29c19')
  })
})
