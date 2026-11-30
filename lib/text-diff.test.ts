import { describe, expect, it } from 'vitest'
import {
  computeBlockGutterMarks,
  computeGitHubSourceDiff,
  computeLineDiff,
  computeMarkdownBlockDiff,
  computeSourceLineGutter,
  computeWordDiff,
  countBodyCharacters,
  splitMarkdownBlocks,
} from './text-diff'

describe('computeLineDiff', () => {
  it('detects unchanged text without diff markers', () => {
    const result = computeLineDiff('a\nb', 'a\nb')
    expect(result.hasChanges).toBe(false)
    expect(result.lines.map(l => l.kind)).toEqual(['context', 'context'])
  })
})

describe('computeWordDiff', () => {
  it('highlights changed English words and Chinese characters inline', () => {
    const en = computeWordDiff('Hello world here', 'Hello nimora here')
    expect(en).toEqual([
      { kind: 'equal', text: 'Hello ' },
      { kind: 'remove', text: 'world' },
      { kind: 'add', text: 'nimora' },
      { kind: 'equal', text: ' here' },
    ])

    const zh = computeWordDiff('移动端底部胶囊', '移动端底部浮层')
    expect(zh.some(s => s.kind === 'remove' && s.text.includes('胶'))).toBe(true)
    expect(zh.some(s => s.kind === 'add' && s.text.includes('浮'))).toBe(true)
  })
})

describe('splitMarkdownBlocks', () => {
  it('splits headings, paragraphs, code fences, alerts, math, tables, lists, and hr', () => {
    const md = [
      '# Title',
      '',
      'Intro line 1',
      'Intro line 2',
      '',
      '```ts',
      'const x = 1',
      '```',
      '',
      '$$',
      'E = mc^2',
      '$$',
      '',
      '> [!NOTE]',
      '> Helpful tip',
      '',
      '| A | B |',
      '| --- | --- |',
      '| 1 | 2 |',
      '',
      '- item one',
      '- item two',
      '',
      '---',
    ].join('\n')

    const blocks = splitMarkdownBlocks(md)
    expect(blocks.map(b => b.kind)).toEqual([
      'heading',
      'paragraph',
      'code',
      'math',
      'alert',
      'table',
      'list',
      'hr',
    ])
    expect(blocks[0]).toMatchObject({ level: 1, text: 'Title' })
    expect(blocks[2]).toMatchObject({ language: 'ts' })
  })
})

describe('computeMarkdownBlockDiff', () => {
  it('pairs similar paragraphs as modify with wordDiff and folds distant unchanged blocks', () => {
    const before = [
      'Paragraph one unchanged',
      '',
      'Paragraph two unchanged',
      '',
      'Paragraph three unchanged',
      '',
      'Context before edit',
      '',
      'We build fast blogs with Next.js today.',
      '',
      'Context after edit',
      '',
      'Trailing paragraph',
    ].join('\n')

    const after = [
      'Paragraph one unchanged',
      '',
      'Paragraph two unchanged',
      '',
      'Paragraph three unchanged',
      '',
      'Context before edit',
      '',
      'We build ultra fast blogs with Next.js today.',
      '',
      'Context after edit',
      '',
      'Trailing paragraph',
    ].join('\n')

    const result = computeMarkdownBlockDiff(before, after, 1)
    expect(result.hasChanges).toBe(true)
    expect(result.modifiedBlocks).toBe(1)
    expect(result.addedBlocks).toBe(0)
    expect(result.removedBlocks).toBe(0)

    const kinds = result.hunks.map(h => h.kind)
    expect(kinds).toEqual(['folded', 'context', 'modify', 'context', 'context'])

    const folded = result.hunks[0]
    expect(folded.kind).toBe('folded')
    if (folded.kind === 'folded') {
      expect(folded.count).toBe(3)
    }

    const modified = result.hunks[2]
    expect(modified.kind).toBe('modify')
    if (modified.kind === 'modify') {
      expect(modified.wordDiff.some(s => s.kind === 'add' && s.text.includes('ultra'))).toBe(true)
    }
  })

  it('keeps distinct added and removed complex blocks separate', () => {
    const before = ['## Keep', '', '```ts\nconst a = 1\n```'].join('\n')
    const after = ['## Keep', '', '| col |\n| --- |\n| val |'].join('\n')
    const result = computeMarkdownBlockDiff(before, after)
    expect(result.modifiedBlocks).toBe(0)
    expect(result.removedBlocks).toBe(1)
    expect(result.addedBlocks).toBe(1)
  })
})

describe('GitHub source diff & gutter helpers', () => {
  it('builds split rows with pure-left removals, pure-right additions, and folded unchanged hunks', () => {
    const before = Array.from({ length: 12 }, (_, idx) => `line ${idx + 1}`).join('\n')
    const lines = before.split('\n')
    lines[1] = 'line 2 edited'
    lines[10] = 'line 11 edited'
    const after = lines.join('\n')

    const result = computeGitHubSourceDiff(before, after, 1)
    expect(result.hasChanges).toBe(true)
    expect(result.addedLines).toBe(2)
    expect(result.removedLines).toBe(2)
    expect(result.hunks.some(h => h.kind === 'folded')).toBe(true)

    const firstChange = result.hunks.find(h => h.kind === 'change')!
    expect(firstChange.kind).toBe('change')
    if (firstChange.kind === 'change') {
      const changeRow = firstChange.rows.find(r => r.kind === 'change')!
      expect(changeRow.leftKind).toBe('remove')
      expect(changeRow.rightKind).toBe('add')
    }
  })

  it('computes line gutter marks and block gutter marks cleanly', () => {
    expect(countBodyCharacters('Hello 世界 \n\t !')).toBe(8)

    const lineGutter = computeSourceLineGutter('a\nb\nc\nd', 'a\nb2\ne\nd')
    expect(lineGutter.lineKinds.get(2)).toBe('modify')
    expect(lineGutter.lineKinds.get(3)).toBe('modify')

    const pureDel = computeSourceLineGutter('a\nb\nc', 'a\nc')
    expect(pureDel.deletedAfterLine.get(1)).toBe(1)

    const beforeBlocks = splitMarkdownBlocks('Keep me unchanged.\n\nOld text here.\n\nDelete me')
    const afterBlocks = splitMarkdownBlocks('Keep me unchanged.\n\nOld text edited here.\n\nAdded block')
    const blockGutter = computeBlockGutterMarks(beforeBlocks, afterBlocks)
    expect(blockGutter.blockKinds).toEqual(['equal', 'modify', 'add'])
  })
})
