import { describe, expect, it } from 'vitest'
import { computeLineDiff } from './diff'

describe('computeLineDiff 行级对比', () => {
  it('能精确标记增删与未改动上下文行', () => {
    const before = ['# Title', '', 'Old intro line.', 'Keep paragraph.', ''].join('\n')
    const after = ['# Title', '', 'New intro line.', 'Added line.', 'Keep paragraph.', ''].join('\n')

    const diff = computeLineDiff(before, after)

    expect(diff.hasChanges).toBe(true)
    expect(diff.removed).toBe(1)
    expect(diff.added).toBe(2)
    expect(diff.lines.filter(line => line.kind === 'remove').map(line => line.text)).toEqual(['Old intro line.'])
    expect(diff.lines.filter(line => line.kind === 'add').map(line => line.text)).toEqual([
      'New intro line.',
      'Added line.',
    ])
  })

  it('内容完全一致时返回 hasChanges = false', () => {
    const diff = computeLineDiff('Same line\nSecond line', 'Same line\nSecond line')
    expect(diff.hasChanges).toBe(false)
    expect(diff.added).toBe(0)
    expect(diff.removed).toBe(0)
  })
})
