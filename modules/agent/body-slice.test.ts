import { describe, expect, it } from 'vitest'
import { extractMarkdownToc, slicePostBody } from './body-slice'
import { MAX_TOOL_BODY_CHARS } from './model'

describe('长文大纲提取与有界分段切片（body-slice）', () => {
  it('提取标题大纲与精确字符偏移量，自动忽略代码围栏内的伪标题', () => {
    const markdown = [
      '# 标题一',
      '',
      '```bash',
      '# 这是注释不是标题',
      '```',
      '',
      '## 第二章',
      '',
      '正文内容',
      '',
      '### 2.1 小节 ###',
    ].join('\n')

    const toc = extractMarkdownToc(markdown)
    expect(toc).toHaveLength(3)
    expect(toc.map(item => ({ level: item.level, text: item.text }))).toEqual([
      { level: 1, text: '标题一' },
      { level: 2, text: '第二章' },
      { level: 3, text: '2.1 小节' },
    ])
    for (const entry of toc) {
      expect(markdown.slice(entry.charOffset)).toMatch(/^#{1,6}\s+/)
    }
  })

  it('短文章零开销原样返回，超长文章附带 TOC、nextOffset 并支持分段续读至结尾', () => {
    const shortBody = '# Short\n\nHello world.'
    expect(slicePostBody(shortBody)).toEqual({
      text: shortBody,
      truncated: false,
      originalChars: shortBody.length,
      offset: 0,
      nextOffset: null,
      toc: [],
    })

    const tailMarker = 'FINAL_CONCLUSION_TOKEN'
    const longBody = `# 开篇\n\n${'甲'.repeat(MAX_TOOL_BODY_CHARS)}\n\n## 结尾总结\n\n${tailMarker}`

    const first = slicePostBody(longBody)
    expect(first.truncated).toBe(true)
    expect(first.offset).toBe(0)
    expect(first.nextOffset).toBe(MAX_TOOL_BODY_CHARS)
    expect(first.originalChars).toBe(longBody.length)
    expect(first.toc.map(item => item.text)).toEqual(['开篇', '结尾总结'])
    expect(first.text).not.toContain(tailMarker)

    const second = slicePostBody(longBody, { offset: first.nextOffset! })
    expect(second.truncated).toBe(true)
    expect(second.offset).toBe(MAX_TOOL_BODY_CHARS)
    expect(second.nextOffset).toBeNull()
    expect(second.text).toContain('## 结尾总结')
    expect(second.text).toContain(tailMarker)

    // 按 TOC 偏移量直接跳转结尾章节
    const conclusionEntry = first.toc.find(item => item.text === '结尾总结')!
    const jumped = slicePostBody(longBody, { offset: conclusionEntry.charOffset, limit: 500 })
    expect(jumped.text).toContain('## 结尾总结')
    expect(jumped.text).toContain(tailMarker)

    // 越界偏移返回明确文末提示
    const pastEnd = slicePostBody(longBody, { offset: longBody.length + 100 })
    expect(pastEnd.nextOffset).toBeNull()
    expect(pastEnd.text).toContain('超过正文末尾')
  })
})
