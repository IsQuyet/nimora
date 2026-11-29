import { describe, expect, it } from 'vitest'
import { splitPlainTextSegments } from './plain-text'

describe('评论纯文本安全分段（plain-text）', () => {
  it('不解析 Markdown 或 HTML，仅将安全的 http/https 链接拆为可点击片段', () => {
    const input = '看看 **加粗** 和 <script>alert(1)</script> 以及 https://example.com/post?a=1，谢谢！'
    const segments = splitPlainTextSegments(input)
    expect(segments).toEqual([
      { kind: 'text', value: '看看 **加粗** 和 <script>alert(1)</script> 以及 ' },
      { kind: 'link', value: 'https://example.com/post?a=1，谢谢！'.slice(0, 'https://example.com/post?a=1'.length), href: 'https://example.com/post?a=1' },
      { kind: 'text', value: '，谢谢！' },
    ])
  })

  it('剥离 URL 末尾的英文标点并忽略非 http 协议', () => {
    const segments = splitPlainTextSegments('Visit (https://nimora.dev/docs). Ignore javascript:alert(1).')
    expect(segments).toEqual([
      { kind: 'text', value: 'Visit (' },
      { kind: 'link', value: 'https://nimora.dev/docs', href: 'https://nimora.dev/docs' },
      { kind: 'text', value: '). Ignore javascript:alert(1).' },
    ])
  })
})
