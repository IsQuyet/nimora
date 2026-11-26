export type DiffLine = {
  kind: 'context' | 'add' | 'remove'
  text: string
  oldLine?: number
  newLine?: number
}

export type LineDiffResult = {
  lines: DiffLine[]
  added: number
  removed: number
  hasChanges: boolean
  truncated?: boolean
}

const MAX_DIFF_MATRIX_CELLS = 40_000

/**
 * 计算两段文本的逐行改动预览（用于 save_post_draft 审批卡片展示）。
 * 超大文本降级为逐行对比并附截断提示，避免浏览器内存暴涨。
 */
export function computeLineDiff(before: string, after: string): LineDiffResult {
  if (before === after) {
    return {
      lines: before === '' ? [] : before.split('\n').map((text, index) => ({
        kind: 'context',
        text,
        oldLine: index + 1,
        newLine: index + 1,
      })),
      added: 0,
      removed: 0,
      hasChanges: false,
    }
  }

  const oldLines = before === '' ? [] : before.split('\n')
  const newLines = after === '' ? [] : after.split('\n')
  const m = oldLines.length
  const n = newLines.length

  if (m * n > MAX_DIFF_MATRIX_CELLS) {
    const fallback: DiffLine[] = [
      ...oldLines.slice(0, 80).map((text, index) => ({ kind: 'remove' as const, text, oldLine: index + 1 })),
      ...newLines.slice(0, 80).map((text, index) => ({ kind: 'add' as const, text, newLine: index + 1 })),
    ]
    return {
      lines: fallback,
      added: newLines.length,
      removed: oldLines.length,
      hasChanges: true,
      truncated: m > 80 || n > 80,
    }
  }

  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (oldLines[i] === newLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1]
      }
    }
  }

  const lines: DiffLine[] = []
  let added = 0
  let removed = 0
  let i = 0
  let j = 0

  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      lines.push({ kind: 'context', text: oldLines[i], oldLine: i + 1, newLine: j + 1 })
      i += 1
      j += 1
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({ kind: 'remove', text: oldLines[i], oldLine: i + 1 })
      removed += 1
      i += 1
    } else {
      lines.push({ kind: 'add', text: newLines[j], newLine: j + 1 })
      added += 1
      j += 1
    }
  }

  while (i < m) {
    lines.push({ kind: 'remove', text: oldLines[i], oldLine: i + 1 })
    removed += 1
    i += 1
  }
  while (j < n) {
    lines.push({ kind: 'add', text: newLines[j], newLine: j + 1 })
    added += 1
    j += 1
  }

  return { lines, added, removed, hasChanges: added > 0 || removed > 0 }
}
