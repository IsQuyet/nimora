import { describe, expect, it } from 'vitest'
import {
  POST_FILE_FORMAT,
  parseMarkdownFile,
  serializeDraftMarkdownFile,
  serializeMarkdownFile,
} from './file-format'

const POST_ID = '019b1234-5678-7890-abcd-123456789abc'

describe('文章 Markdown 文件协议 (nimora-post/v2)', () => {
  it('原生 Markdown 无需 Front Matter，自动提取开头 H1 作为标题并剥离重复主标题', () => {
    const parsed = parseMarkdownFile('# 关于隐私\n\n第一段正文。\n\n## 小节\n\n内容。')
    expect(parsed.success).toBe(true)
    if (!parsed.success) return
    expect(parsed.data.id).toBeUndefined()
    expect(parsed.data.title).toBe('关于隐私')
    expect(parsed.data.date).toBeNull()
    expect(parsed.data.body).toBe('第一段正文。\n\n## 小节\n\n内容。')
  })

  it('支持 Setext H1 并忽略代码块内的 # 井号行', () => {
    const setext = parseMarkdownFile('Setext 标题\n===========\n\n正文。')
    expect(setext.success).toBe(true)
    if (setext.success) {
      expect(setext.data.title).toBe('Setext 标题')
      expect(setext.data.body).toBe('正文。')
    }

    const codeOnly = parseMarkdownFile('```bash\n# not a heading\necho hi\n```\n')
    expect(codeOnly.success).toBe(false)
  })

  it('H1 优先于 Front Matter title；无 H1 时使用 title 并在导出时双向补全', () => {
    const conflict = parseMarkdownFile('---\ntitle: 旧标题\ndate: 2026-06-15\ncategory: 思考\ntags: [数据, 隐私]\n---\n\n# 实际标题\n\n正文内容。\n')
    expect(conflict.success).toBe(true)
    if (!conflict.success) return
    expect(conflict.data.title).toBe('实际标题')
    expect(conflict.data.date).toBe('2026-06-15')
    expect(conflict.data.category).toBe('思考')
    expect(conflict.data.tags).toEqual(['数据', '隐私'])
    expect(conflict.data.body).toBe('正文内容。\n')

    const exported = serializeMarkdownFile({ id: POST_ID, ...conflict.data })
    expect(exported).toContain(`format: "${POST_FILE_FORMAT}"`)
    expect(exported).toContain(`id: "${POST_ID}"`)
    expect(exported).toContain('# 实际标题\n\n正文内容。')

    const roundTrip = parseMarkdownFile(exported)
    expect(roundTrip).toEqual({
      success: true,
      data: { id: POST_ID, ...conflict.data },
    })
  })

  it('独立本地草稿导出只含作者元数据，不携带系统 id 与 format', () => {
    const draftMd = serializeDraftMarkdownFile({
      title: '本地随笔',
      date: '2026-06-15',
      category: '笔记',
      tags: ['想法'],
      coverImage: '',
      body: '随手记录。',
    })
    expect(draftMd).not.toContain('format:')
    expect(draftMd).not.toContain('id:')
    expect(draftMd).toContain('# 本地随笔')

    const reparsed = parseMarkdownFile(draftMd)
    expect(reparsed.success).toBe(true)
    if (reparsed.success) {
      expect(reparsed.data.id).toBeUndefined()
      expect(reparsed.data.title).toBe('本地随笔')
      expect(reparsed.data.date).toBe('2026-06-15')
      expect(reparsed.data.body).toBe('随手记录。')
    }
  })

  it('拒绝非法 YAML、未闭合 Front Matter、未知字段与缺失标题', () => {
    expect(parseMarkdownFile('---\ntitle: Broken\n').success).toBe(false)
    expect(parseMarkdownFile('---\ntitle: Ok\nunknown: 1\n---\nBody').success).toBe(false)
    expect(parseMarkdownFile('只有正文没有标题。').success).toBe(false)
    expect(parseMarkdownFile('---\ntitle: Ok\ndate: 2026-02-30\n---\nBody').success).toBe(false)
  })
})
