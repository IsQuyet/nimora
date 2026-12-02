import { describe, expect, it } from 'vitest'
import {
  extractMermaidBlocks,
  hashMermaidSource,
  sanitizeMermaidSvg,
} from './mermaid-static'

describe('mermaid-static 工具', () => {
  it('能提取并去重 Markdown 中的 mermaid 代码块，忽略其他语言块', () => {
    const markdown = [
      '```ts',
      'const x = 1',
      '```',
      '',
      '```mermaid',
      'flowchart LR',
      '  A --> B',
      '```',
      '',
      '~~~MERMAID',
      'flowchart LR',
      '  A --> B',
      '~~~',
      '',
      '```mermaid',
      'sequenceDiagram',
      '  Alice->>Bob: Hi',
      '```',
    ].join('\n')

    expect(extractMermaidBlocks(markdown)).toEqual([
      'flowchart LR\n  A --> B',
      'sequenceDiagram\n  Alice->>Bob: Hi',
    ])
  })

  it('对 CRLF 与首尾空白归一化后输出一致的 32 位哈希', () => {
    const a = hashMermaidSource('flowchart LR\r\n  A --> B\r\n')
    const b = hashMermaidSource('  flowchart LR\n  A --> B  ')
    expect(a).toBe(b)
    expect(a).toMatch(/^[0-9a-f]{32}$/)
  })

  it('严格清洗 SVG 中的 script、foreignObject、事件属性、animate 与危险 URI', () => {
    const dirty =
      '<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(1)</script><foreignObject><div>x</div></foreignObject><animate attributeName="href" values="javascript:alert(1)" /><use href="https://evil.test/x.svg#a" /><a xlink:href="javascript:alert(1)"><text onclick="evil()">OK</text></a></svg>'
    const cleaned = sanitizeMermaidSvg(dirty)
    expect(cleaned).not.toBeNull()
    expect(cleaned).not.toContain('<script')
    expect(cleaned).not.toContain('foreignObject')
    expect(cleaned).not.toContain('<animate')
    expect(cleaned).not.toContain('evil.test')
    expect(cleaned).not.toContain('onload=')
    expect(cleaned).not.toContain('onclick=')
    expect(cleaned).not.toContain('javascript:')
    expect(cleaned).toContain('<text>OK</text>')
    expect(sanitizeMermaidSvg('<div>not svg</div>')).toBeNull()
  })
})
