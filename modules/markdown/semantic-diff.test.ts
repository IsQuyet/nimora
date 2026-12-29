import { describe, expect, it } from 'vitest'
import {
  areMarkdownSemanticallyEqual,
  computeSemanticBlockDiff,
  parseSemanticMarkdownBlocks,
} from './semantic-diff'

describe('AST 语义规范化与顶级块级 Diff', () => {
  it('渲染效果等价的 Markdown 写法（列表符、粗斜体符号、表格空格、多余空行）不产生任何 Diff', () => {
    const before = [
      '# Title',
      '',
      'Hello __world__ and _italic_.',
      '',
      '* Item A',
      '* Item B',
      '',
      '| Name | Value |',
      '| --- | --- |',
      '| Foo | 1 |',
    ].join('\n')

    const after = [
      '# Title',
      '',
      '',
      'Hello **world** and *italic*.',
      '',
      '- Item A',
      '- Item B',
      '',
      '| Name   | Value |',
      '| ------ | ----- |',
      '| Foo    | 1     |',
      '',
    ].join('\n')

    expect(areMarkdownSemanticallyEqual(before, after)).toBe(true)
    const diff = computeSemanticBlockDiff(before, after)
    expect(diff.hasChanges).toBe(false)
    expect(diff.addedBlocks).toBe(0)
    expect(diff.removedBlocks).toBe(0)
    expect(diff.modifiedBlocks).toBe(0)
    expect(diff.formatOnlyBlocks).toBeGreaterThan(0)
  })

  it('代码块缩进变化被视为真实语义改动，不会被错误折叠', () => {
    const before = '```python\n    return 1\n```'
    const after = '```python\nreturn 1\n```'
    expect(areMarkdownSemanticallyEqual(before, after)).toBe(false)
    const diff = computeSemanticBlockDiff(before, after)
    expect(diff.hasChanges).toBe(true)
  })

  it('真实语义改动（段落文字变化、新增块、删除块、代码块 meta 变更）能准确按顶级块识别', () => {
    const before = [
      '## Section',
      '',
      'The quick brown fox jumps over the lazy dog.',
      '',
      'Keep anchor one unchanged.',
      '',
      'Removed block.',
      '',
      'Keep anchor two unchanged.',
      '',
      '```ts title="a.ts"',
      'const x = 1',
      '```',
    ].join('\n')

    const after = [
      '## Section',
      '',
      'The quick red fox jumps over the lazy dog.',
      '',
      'Keep anchor one unchanged.',
      '',
      'Keep anchor two unchanged.',
      '',
      '```ts title="b.ts"',
      'const x = 1',
      '```',
      '',
      'Newly added paragraph.',
    ].join('\n')

    const blocks = parseSemanticMarkdownBlocks(after)
    expect(blocks.map(b => b.kind)).toEqual(['heading', 'paragraph', 'paragraph', 'paragraph', 'code', 'paragraph'])

    const diff = computeSemanticBlockDiff(before, after)
    expect(diff.hasChanges).toBe(true)
    expect(diff.modifiedBlocks).toBe(1)
    expect(diff.removedBlocks).toBeGreaterThanOrEqual(1)
    expect(diff.addedBlocks).toBeGreaterThanOrEqual(1)
  })
})
