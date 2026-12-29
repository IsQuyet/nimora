/**
 * 公共文本与 Markdown 块级 Diff 引擎：
 * - 逐行 LCS Diff（供 AI 修订预览、源码 Diff 与编辑器装订线）
 * - GitHub 风格分栏/合并源码 Diff（左侧基线仅删、右侧目标仅增、移动端先删后增、未变更上下文折叠）
 * - 编辑器块级与行级 Gutter 变更标记计算
 * - 行内词/字符级 Diff 与 Markdown 语义块拆分 + 块级对比
 */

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

export type TextSpanDiff = {
  kind: 'equal' | 'add' | 'remove'
  text: string
}

export type MarkdownBlockKind =
  | 'heading'
  | 'code'
  | 'math'
  | 'table'
  | 'alert'
  | 'blockquote'
  | 'list'
  | 'image'
  | 'hr'
  | 'paragraph'

export type MarkdownBlock = {
  kind: MarkdownBlockKind
  raw: string
  /** 可选 AST 规范化语义指纹；提供时块级 Diff 与 Gutter 对比按语义等价性而非原始符号写法判断。 */
  semanticKey?: string
  text: string
  level?: number
  language?: string
}

function sameMarkdownBlock(a: MarkdownBlock, b: MarkdownBlock): boolean {
  return a.kind === b.kind && (a.semanticKey ?? a.raw) === (b.semanticKey ?? b.raw)
}

export type BlockDiffEntry =
  | {
      kind: 'context'
      block: MarkdownBlock
    }
  | {
      kind: 'format'
      oldBlock: MarkdownBlock
      newBlock: MarkdownBlock
    }
  | {
      kind: 'add'
      block: MarkdownBlock
    }
  | {
      kind: 'remove'
      block: MarkdownBlock
    }
  | {
      kind: 'modify'
      oldBlock: MarkdownBlock
      newBlock: MarkdownBlock
      wordDiff: TextSpanDiff[]
    }

export type BlockDiffHunk =
  | BlockDiffEntry
  | {
      kind: 'folded'
      id: string
      count: number
      blocks: MarkdownBlock[]
    }

export type MarkdownBlockDiffResult = {
  hunks: BlockDiffHunk[]
  addedBlocks: number
  removedBlocks: number
  modifiedBlocks: number
  formatOnlyBlocks?: number
  hasChanges: boolean
  truncated?: boolean
}

export type SplitDiffRow = {
  kind: 'context' | 'change'
  leftLine?: number
  leftText?: string
  leftKind: 'context' | 'remove' | 'empty'
  rightLine?: number
  rightText?: string
  rightKind: 'context' | 'add' | 'empty'
}

export type SourceDiffHunk =
  | {
      kind: 'folded'
      id: string
      count: number
      rows: SplitDiffRow[]
      unifiedLines: DiffLine[]
    }
  | {
      kind: 'change'
      id: string
      hunkIndex: number
      rows: SplitDiffRow[]
      unifiedLines: DiffLine[]
    }

export type GitHubSourceDiffResult = {
  hunks: SourceDiffHunk[]
  addedLines: number
  removedLines: number
  hasChanges: boolean
  truncated?: boolean
}

export type SourceLineGutterResult = {
  /** 1-based line numbers in current text */
  lineKinds: Map<number, 'add' | 'modify'>
  /** 0-based gap after line `n` (`0` = before first line) -> count of deleted baseline lines */
  deletedAfterLine: Map<number, number>
}

export type BlockGutterResult = {
  blockKinds: Array<'equal' | 'add' | 'modify'>
  /** index `0..currentBlocks.length` (`currentBlocks.length` = after last block) -> deleted raw previews */
  deletedBeforeBlock: Map<number, string[]>
}

type LcsOp =
  | { kind: 'context'; oldIndex: number; newIndex: number }
  | { kind: 'remove'; oldIndex: number }
  | { kind: 'add'; newIndex: number }

const MAX_DIFF_MATRIX_CELLS = 40_000
const MAX_WORD_DIFF_MATRIX_CELLS = 20_000
const INLINE_PAIRABLE_KINDS = new Set<MarkdownBlockKind>([
  'paragraph',
  'heading',
  'blockquote',
  'list',
])

/**
 * 统计正文非空白字符数，与 PostgreSQL 端的字数统计口径保持一致。
 */
export function countBodyCharacters(body: string): number {
  if (!body) return 0
  return body.replace(/\s+/gu, '').length
}

function computeLcsOps<T>(
  oldItems: readonly T[],
  newItems: readonly T[],
  isEqual: (a: T, b: T) => boolean,
  maxMatrixCells: number,
): LcsOp[] | null {
  const m = oldItems.length
  const n = newItems.length
  if (m * n > maxMatrixCells) return null

  const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1))
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (isEqual(oldItems[i], newItems[j])) {
        dp[i][j] = dp[i + 1][j + 1] + 1
      } else {
        dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1]
      }
    }
  }

  const ops: LcsOp[] = []
  let i = 0
  let j = 0

  while (i < m && j < n) {
    if (isEqual(oldItems[i], newItems[j])) {
      ops.push({ kind: 'context', oldIndex: i, newIndex: j })
      i += 1
      j += 1
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ kind: 'remove', oldIndex: i })
      i += 1
    } else {
      ops.push({ kind: 'add', newIndex: j })
      j += 1
    }
  }

  while (i < m) {
    ops.push({ kind: 'remove', oldIndex: i })
    i += 1
  }
  while (j < n) {
    ops.push({ kind: 'add', newIndex: j })
    j += 1
  }

  return ops
}

/**
 * 基于 LCS 计算两份多行文本的逐行 Diff。
 * 超大文本降级为逐行对比并附截断提示，避免浏览器内存暴涨。
 */
export function computeLineDiff(before: string, after: string): LineDiffResult {
  if (before === after) {
    return {
      lines:
        before === ''
          ? []
          : before.split('\n').map((text, index) => ({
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

  // 先裁剪首尾公共前后缀，大幅缩小长文章局部编辑时的 LCS 矩阵规模，避免超 200 行直接退化
  let prefixCount = 0
  const maxPrefix = Math.min(oldLines.length, newLines.length)
  while (prefixCount < maxPrefix && oldLines[prefixCount] === newLines[prefixCount]) {
    prefixCount += 1
  }

  let suffixCount = 0
  const maxSuffix = Math.min(oldLines.length - prefixCount, newLines.length - prefixCount)
  while (
    suffixCount < maxSuffix &&
    oldLines[oldLines.length - 1 - suffixCount] === newLines[newLines.length - 1 - suffixCount]
  ) {
    suffixCount += 1
  }

  const oldMiddle = oldLines.slice(prefixCount, oldLines.length - suffixCount)
  const newMiddle = newLines.slice(prefixCount, newLines.length - suffixCount)
  const ops = computeLcsOps(oldMiddle, newMiddle, (a, b) => a === b, MAX_DIFF_MATRIX_CELLS)

  const prefixLines: DiffLine[] = []
  for (let i = 0; i < prefixCount; i++) {
    prefixLines.push({
      kind: 'context',
      text: oldLines[i],
      oldLine: i + 1,
      newLine: i + 1,
    })
  }

  const suffixLines: DiffLine[] = []
  for (let i = 0; i < suffixCount; i++) {
    const oldIndex = oldLines.length - suffixCount + i
    const newIndex = newLines.length - suffixCount + i
    suffixLines.push({
      kind: 'context',
      text: oldLines[oldIndex],
      oldLine: oldIndex + 1,
      newLine: newIndex + 1,
    })
  }

  if (!ops) {
    const fallback: DiffLine[] = [
      ...prefixLines,
      ...oldMiddle.slice(0, 80).map((text, index) => ({
        kind: 'remove' as const,
        text,
        oldLine: prefixCount + index + 1,
      })),
      ...newMiddle.slice(0, 80).map((text, index) => ({
        kind: 'add' as const,
        text,
        newLine: prefixCount + index + 1,
      })),
      ...suffixLines,
    ]
    return {
      lines: fallback,
      added: newMiddle.length,
      removed: oldMiddle.length,
      hasChanges: true,
      truncated: oldMiddle.length > 80 || newMiddle.length > 80,
    }
  }

  const lines: DiffLine[] = [...prefixLines]
  let added = 0
  let removed = 0

  for (const op of ops) {
    if (op.kind === 'context') {
      lines.push({
        kind: 'context',
        text: oldMiddle[op.oldIndex],
        oldLine: prefixCount + op.oldIndex + 1,
        newLine: prefixCount + op.newIndex + 1,
      })
    } else if (op.kind === 'remove') {
      lines.push({
        kind: 'remove',
        text: oldMiddle[op.oldIndex],
        oldLine: prefixCount + op.oldIndex + 1,
      })
      removed += 1
    } else {
      lines.push({
        kind: 'add',
        text: newMiddle[op.newIndex],
        newLine: prefixCount + op.newIndex + 1,
      })
      added += 1
    }
  }
  lines.push(...suffixLines)

  return { lines, added, removed, hasChanges: added > 0 || removed > 0 }
}

function buildSplitRowsFromUnified(lines: readonly DiffLine[]): SplitDiffRow[] {
  const rows: SplitDiffRow[] = []
  let idx = 0

  while (idx < lines.length) {
    const line = lines[idx]
    if (line.kind === 'context') {
      rows.push({
        kind: 'context',
        leftLine: line.oldLine,
        leftText: line.text,
        leftKind: 'context',
        rightLine: line.newLine,
        rightText: line.text,
        rightKind: 'context',
      })
      idx += 1
      continue
    }

    const removes: DiffLine[] = []
    const adds: DiffLine[] = []
    while (idx < lines.length && lines[idx].kind !== 'context') {
      if (lines[idx].kind === 'remove') removes.push(lines[idx])
      else adds.push(lines[idx])
      idx += 1
    }

    const rowCount = Math.max(removes.length, adds.length)
    for (let k = 0; k < rowCount; k += 1) {
      const rem = removes[k]
      const add = adds[k]
      rows.push({
        kind: 'change',
        leftLine: rem?.oldLine,
        leftText: rem?.text,
        leftKind: rem ? 'remove' : 'empty',
        rightLine: add?.newLine,
        rightText: add?.text,
        rightKind: add ? 'add' : 'empty',
      })
    }
  }

  return rows
}

/**
 * 构建 GitHub 风格源码 Diff Hunk：
 * - 桌面双栏：`rows` 左侧仅含基线删除行，右侧仅含新增行，对齐互补空位；
 * - 移动单栏：`unifiedLines` 先删后增；
 * - 超出前后 `contextLines` 范围的连续未变更行折叠为可展开 Hunk。
 */
export function computeGitHubSourceDiff(
  before: string,
  after: string,
  contextLines = 3,
): GitHubSourceDiffResult {
  const lineResult = computeLineDiff(before, after)
  if (!lineResult.hasChanges) {
    const rows = buildSplitRowsFromUnified(lineResult.lines)
    return {
      hunks:
        rows.length > 0
          ? [
              {
                kind: 'folded',
                id: 'fold-all',
                count: rows.length,
                rows,
                unifiedLines: lineResult.lines,
              },
            ]
          : [],
      addedLines: 0,
      removedLines: 0,
      hasChanges: false,
      truncated: lineResult.truncated,
    }
  }

  const lines = lineResult.lines
  const safeContext = Math.max(0, Math.floor(contextLines))
  const keep = new Array<boolean>(lines.length).fill(false)

  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].kind !== 'context') {
      const start = Math.max(0, i - safeContext)
      const end = Math.min(lines.length - 1, i + safeContext)
      for (let k = start; k <= end; k += 1) keep[k] = true
    }
  }

  const hunks: SourceDiffHunk[] = []
  let foldSeq = 0
  let changeSeq = 0
  let i = 0

  while (i < lines.length) {
    if (!keep[i]) {
      const hidden: DiffLine[] = []
      while (i < lines.length && !keep[i]) {
        hidden.push(lines[i])
        i += 1
      }
      // 仅剩 1~2 行不值得折叠，直接合并到可读上下文中
      if (hidden.length <= 2) {
        const last = hunks[hunks.length - 1]
        if (last && last.kind === 'change') {
          last.unifiedLines.push(...hidden)
          last.rows.push(...buildSplitRowsFromUnified(hidden))
        } else {
          hunks.push({
            kind: 'change',
            id: `hunk-${changeSeq}`,
            hunkIndex: changeSeq,
            rows: buildSplitRowsFromUnified(hidden),
            unifiedLines: [...hidden],
          })
          changeSeq += 1
        }
      } else {
        foldSeq += 1
        hunks.push({
          kind: 'folded',
          id: `fold-${foldSeq}`,
          count: hidden.length,
          rows: buildSplitRowsFromUnified(hidden),
          unifiedLines: hidden,
        })
      }
      continue
    }

    const visibleLines: DiffLine[] = []
    while (i < lines.length && keep[i]) {
      visibleLines.push(lines[i])
      i += 1
    }
    const idx = changeSeq
    changeSeq += 1
    hunks.push({
      kind: 'change',
      id: `hunk-${idx}`,
      hunkIndex: idx,
      rows: buildSplitRowsFromUnified(visibleLines),
      unifiedLines: visibleLines,
    })
  }

  return {
    hunks,
    addedLines: lineResult.added,
    removedLines: lineResult.removed,
    hasChanges: true,
    truncated: lineResult.truncated,
  }
}

/**
 * 计算源码编辑器的左侧装订线标记（新增绿 / 修改黄 / 删除红点）。
 */
export function computeSourceLineGutter(
  baseline: string,
  current: string,
): SourceLineGutterResult {
  const lineKinds = new Map<number, 'add' | 'modify'>()
  const deletedAfterLine = new Map<number, number>()
  if (baseline === current) return { lineKinds, deletedAfterLine }

  const lineResult = computeLineDiff(baseline, current)
  const lines = lineResult.lines
  let lastNewLine = 0
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    if (line.kind === 'context') {
      if (line.newLine) lastNewLine = line.newLine
      i += 1
      continue
    }

    const removes: DiffLine[] = []
    const adds: DiffLine[] = []
    while (i < lines.length && lines[i].kind !== 'context') {
      if (lines[i].kind === 'remove') removes.push(lines[i])
      else adds.push(lines[i])
      i += 1
    }

    if (adds.length === 0 && removes.length > 0) {
      deletedAfterLine.set(
        lastNewLine,
        (deletedAfterLine.get(lastNewLine) ?? 0) + removes.length,
      )
    } else if (removes.length === 0 && adds.length > 0) {
      for (const a of adds) {
        if (a.newLine) {
          lineKinds.set(a.newLine, 'add')
          lastNewLine = a.newLine
        }
      }
    } else {
      const modifiedCount = Math.min(removes.length, adds.length)
      adds.forEach((a, idx) => {
        if (a.newLine) {
          lineKinds.set(a.newLine, idx < modifiedCount ? 'modify' : 'add')
          lastNewLine = a.newLine
        }
      })
    }
  }

  return { lineKinds, deletedAfterLine }
}

/**
 * 计算所见即所得编辑器的块级装订线标记（新增绿 / 修改黄 / 删除标记）。
 */
export function computeBlockGutterMarks(
  baselineBlocks: readonly MarkdownBlock[],
  currentBlocks: readonly MarkdownBlock[],
): BlockGutterResult {
  const blockKinds = new Array<'equal' | 'add' | 'modify'>(currentBlocks.length).fill('equal')
  const deletedBeforeBlock = new Map<number, string[]>()

  const ops = computeLcsOps(
    baselineBlocks,
    currentBlocks,
    sameMarkdownBlock,
    MAX_DIFF_MATRIX_CELLS,
  )
  if (!ops) return { blockKinds, deletedBeforeBlock }

  let i = 0
  let curCursor = 0

  while (i < ops.length) {
    const op = ops[i]
    if (op.kind === 'context') {
      curCursor = op.newIndex + 1
      i += 1
      continue
    }

    const removes: MarkdownBlock[] = []
    const adds: number[] = []
    while (i < ops.length && ops[i].kind !== 'context') {
      const currentOp = ops[i]
      if (currentOp.kind === 'remove') removes.push(baselineBlocks[currentOp.oldIndex])
      else if (currentOp.kind === 'add') adds.push(currentOp.newIndex)
      i += 1
    }

    if (adds.length === 0 && removes.length > 0) {
      const existing = deletedBeforeBlock.get(curCursor) ?? []
      deletedBeforeBlock.set(curCursor, [
        ...existing,
        ...removes.map(b => b.text || b.raw),
      ])
    } else if (removes.length === 0 && adds.length > 0) {
      for (const addIdx of adds) {
        blockKinds[addIdx] = 'add'
        curCursor = addIdx + 1
      }
    } else {
      const pairCount = Math.min(removes.length, adds.length)
      const unmatchedRemoves: string[] = []
      adds.forEach((addIdx, idx) => {
        if (idx < pairCount) {
          const oldBlock = removes[idx]
          const newBlock = currentBlocks[addIdx]
          if (canPairAsModifiedBlock(oldBlock, newBlock)) {
            blockKinds[addIdx] = 'modify'
          } else {
            blockKinds[addIdx] = 'add'
            unmatchedRemoves.push(oldBlock.text || oldBlock.raw)
          }
        } else {
          blockKinds[addIdx] = 'add'
        }
        curCursor = addIdx + 1
      })
      for (let r = pairCount; r < removes.length; r += 1) {
        unmatchedRemoves.push(removes[r].text || removes[r].raw)
      }
      if (unmatchedRemoves.length > 0) {
        const anchorIdx = adds[0] ?? curCursor
        const existing = deletedBeforeBlock.get(anchorIdx) ?? []
        deletedBeforeBlock.set(anchorIdx, [...existing, ...unmatchedRemoves])
      }
    }
  }

  return { blockKinds, deletedBeforeBlock }
}

/**
 * 将中英文混合文本切分为适配行内 Diff 的词/单字粒度 token 序列。
 */
function tokenizeForInlineDiff(text: string): string[] {
  if (!text) return []
  return (
    text.match(
      /\s+|[A-Za-z0-9_]+|[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]|./gu,
    ) ?? []
  )
}

function mergeTextSpans(spans: TextSpanDiff[]): TextSpanDiff[] {
  const merged: TextSpanDiff[] = []
  for (const span of spans) {
    if (!span.text) continue
    const prev = merged[merged.length - 1]
    if (prev && prev.kind === span.kind) {
      prev.text += span.text
    } else {
      merged.push({ ...span })
    }
  }
  return merged
}

/**
 * 计算两段短文本（标题、段落、元数据值）的词/字符级高亮 Diff。
 */
export function computeWordDiff(before: string, after: string): TextSpanDiff[] {
  if (before === after) {
    return before ? [{ kind: 'equal', text: before }] : []
  }
  if (!before) return [{ kind: 'add', text: after }]
  if (!after) return [{ kind: 'remove', text: before }]

  const oldTokens = tokenizeForInlineDiff(before)
  const newTokens = tokenizeForInlineDiff(after)
  const ops = computeLcsOps(
    oldTokens,
    newTokens,
    (a, b) => a === b,
    MAX_WORD_DIFF_MATRIX_CELLS,
  )

  if (!ops) {
    return [
      { kind: 'remove', text: before },
      { kind: 'add', text: after },
    ]
  }

  const raw: TextSpanDiff[] = ops.map(op => {
    if (op.kind === 'context') {
      return { kind: 'equal', text: oldTokens[op.oldIndex] }
    }
    if (op.kind === 'remove') {
      return { kind: 'remove', text: oldTokens[op.oldIndex] }
    }
    return { kind: 'add', text: newTokens[op.newIndex] }
  })

  return mergeTextSpans(raw)
}

const FENCE_OPEN_RE = /^\s{0,3}(`{3,}|~{3,})(.*)$/
const HEADING_RE = /^\s{0,3}(#{1,6})(?:\s+(.*?))?\s*#*$/
const HR_RE = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/
const IMAGE_LINE_RE = /^\s*!\[[^\]]*\]\([^)]+\)\s*$/
const BLOCKQUOTE_RE = /^\s{0,3}>\s?(.*)$/
const ALERT_START_RE = /^\s{0,3}>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i
const LIST_ITEM_RE = /^\s{0,3}(?:[-*+]|\d+[.)])\s+/
const TABLE_DELIM_RE =
  /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/

function isTableStart(lines: string[], index: number): boolean {
  if (index + 1 >= lines.length) return false
  return lines[index].includes('|') && TABLE_DELIM_RE.test(lines[index + 1])
}

function isBlockStarter(lines: string[], index: number): boolean {
  const line = lines[index]
  if (line.trim() === '') return true
  if (FENCE_OPEN_RE.test(line)) return true
  if (line.trimStart().startsWith('$$')) return true
  if (HEADING_RE.test(line)) return true
  if (HR_RE.test(line)) return true
  if (IMAGE_LINE_RE.test(line)) return true
  if (BLOCKQUOTE_RE.test(line)) return true
  if (LIST_ITEM_RE.test(line)) return true
  if (isTableStart(lines, index)) return true
  return false
}

/**
 * 将 Markdown 源码按语义块切分为段落、标题、代码、公式、引用/提示块、表格、列表等单元。
 */
export function splitMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const normalized = markdown.replace(/\r\n?/g, '\n')
  if (!normalized.trim()) return []

  const lines = normalized.split('\n')
  const blocks: MarkdownBlock[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    if (line.trim() === '') {
      i += 1
      continue
    }

    const fenceMatch = FENCE_OPEN_RE.exec(line)
    if (fenceMatch) {
      const fence = fenceMatch[1]
      const fenceChar = fence[0]
      const fenceLen = fence.length
      const language = fenceMatch[2].trim().split(/\s+/)[0] || undefined
      const start = i
      i += 1
      while (i < lines.length) {
        const closeMatch = /^\s{0,3}(`{3,}|~{3,})\s*$/.exec(lines[i])
        if (
          closeMatch &&
          closeMatch[1][0] === fenceChar &&
          closeMatch[1].length >= fenceLen
        ) {
          i += 1
          break
        }
        i += 1
      }
      const raw = lines.slice(start, i).join('\n')
      blocks.push({ kind: 'code', raw, text: raw, language })
      continue
    }

    if (line.trimStart().startsWith('$$')) {
      const start = i
      const trimmed = line.trim()
      if (trimmed.length > 2 && trimmed.endsWith('$$')) {
        i += 1
      } else {
        i += 1
        while (i < lines.length) {
          if (lines[i].trim() === '$$' || lines[i].trimEnd().endsWith('$$')) {
            i += 1
            break
          }
          i += 1
        }
      }
      const raw = lines.slice(start, i).join('\n')
      blocks.push({ kind: 'math', raw, text: raw })
      continue
    }

    if (HR_RE.test(line)) {
      blocks.push({ kind: 'hr', raw: line.trim(), text: '' })
      i += 1
      continue
    }

    const headingMatch = HEADING_RE.exec(line)
    if (headingMatch) {
      const level = headingMatch[1].length
      const text = (headingMatch[2] ?? '').trim()
      blocks.push({ kind: 'heading', raw: line.trimEnd(), text, level })
      i += 1
      continue
    }

    if (IMAGE_LINE_RE.test(line)) {
      const raw = line.trim()
      blocks.push({ kind: 'image', raw, text: raw })
      i += 1
      continue
    }

    if (BLOCKQUOTE_RE.test(line)) {
      const isAlert = ALERT_START_RE.test(line)
      const start = i
      const innerLines: string[] = []
      while (i < lines.length) {
        const quoteMatch = BLOCKQUOTE_RE.exec(lines[i])
        if (!quoteMatch) break
        innerLines.push(quoteMatch[1])
        i += 1
      }
      const raw = lines.slice(start, i).join('\n')
      blocks.push({
        kind: isAlert ? 'alert' : 'blockquote',
        raw,
        text: innerLines.join('\n').trim(),
      })
      continue
    }

    if (isTableStart(lines, i)) {
      const start = i
      i += 2
      while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) {
        i += 1
      }
      const raw = lines.slice(start, i).join('\n')
      blocks.push({ kind: 'table', raw, text: raw })
      continue
    }

    if (LIST_ITEM_RE.test(line)) {
      const start = i
      i += 1
      while (i < lines.length) {
        const nextLine = lines[i]
        if (nextLine.trim() === '') break
        if (LIST_ITEM_RE.test(nextLine) || /^\s{2,}/.test(nextLine)) {
          i += 1
          continue
        }
        if (isBlockStarter(lines, i)) break
        i += 1
      }
      const raw = lines.slice(start, i).join('\n')
      blocks.push({ kind: 'list', raw, text: raw })
      continue
    }

    const start = i
    i += 1
    while (i < lines.length && !isBlockStarter(lines, i)) {
      i += 1
    }
    const raw = lines.slice(start, i).join('\n')
    blocks.push({ kind: 'paragraph', raw, text: raw })
  }

  return blocks
}

function estimateWordSimilarity(before: string, after: string): number {
  const aTokens = tokenizeForInlineDiff(before).filter(t => t.trim().length > 0)
  const bTokens = tokenizeForInlineDiff(after).filter(t => t.trim().length > 0)
  if (aTokens.length === 0 || bTokens.length === 0) return 0

  const bCounts = new Map<string, number>()
  for (const token of bTokens) {
    bCounts.set(token, (bCounts.get(token) ?? 0) + 1)
  }

  let shared = 0
  for (const token of aTokens) {
    const count = bCounts.get(token) ?? 0
    if (count > 0) {
      shared += 1
      bCounts.set(token, count - 1)
    }
  }

  return (2 * shared) / (aTokens.length + bTokens.length)
}

function canPairAsModifiedBlock(
  oldBlock: MarkdownBlock,
  newBlock: MarkdownBlock,
): boolean {
  if (!INLINE_PAIRABLE_KINDS.has(oldBlock.kind)) return false
  if (!INLINE_PAIRABLE_KINDS.has(newBlock.kind)) return false
  if (oldBlock.kind !== newBlock.kind) return false
  return estimateWordSimilarity(oldBlock.text, newBlock.text) >= 0.25
}

function pairModifiedEntries(entries: BlockDiffEntry[]): {
  entries: BlockDiffEntry[]
  addedBlocks: number
  removedBlocks: number
  modifiedBlocks: number
} {
  const paired: BlockDiffEntry[] = []
  let addedBlocks = 0
  let removedBlocks = 0
  let modifiedBlocks = 0
  let idx = 0

  while (idx < entries.length) {
    if (entries[idx].kind === 'context' || entries[idx].kind === 'format') {
      paired.push(entries[idx])
      idx += 1
      continue
    }

    const removes: Extract<BlockDiffEntry, { kind: 'remove' }>[] = []
    const adds: Extract<BlockDiffEntry, { kind: 'add' }>[] = []
    while (idx < entries.length && entries[idx].kind !== 'context' && entries[idx].kind !== 'format') {
      const current = entries[idx]
      if (current.kind === 'remove') removes.push(current)
      else if (current.kind === 'add') adds.push(current)
      idx += 1
    }

    const pairCount = Math.min(removes.length, adds.length)
    let pairedCount = 0
    if (removes.length === adds.length) {
      let allPairable = true
      for (let k = 0; k < pairCount; k += 1) {
        if (!canPairAsModifiedBlock(removes[k].block, adds[k].block)) {
          allPairable = false
          break
        }
      }
      if (allPairable) {
        for (let k = 0; k < pairCount; k += 1) {
          paired.push({
            kind: 'modify',
            oldBlock: removes[k].block,
            newBlock: adds[k].block,
            wordDiff: computeWordDiff(removes[k].block.text, adds[k].block.text),
          })
          modifiedBlocks += 1
        }
        pairedCount = pairCount
      }
    }

    if (pairedCount === 0) {
      for (const r of removes) {
        paired.push(r)
        removedBlocks += 1
      }
      for (const a of adds) {
        paired.push(a)
        addedBlocks += 1
      }
    }
  }

  return { entries: paired, addedBlocks, removedBlocks, modifiedBlocks }
}

function foldContextHunks(
  entries: BlockDiffEntry[],
  contextBlocks: number,
): BlockDiffHunk[] {
  const safeContext = Math.max(0, Math.floor(contextBlocks))
  const visible = new Array<boolean>(entries.length).fill(false)

  for (let i = 0; i < entries.length; i += 1) {
    if (entries[i].kind !== 'context') {
      const start = Math.max(0, i - safeContext)
      const end = Math.min(entries.length - 1, i + safeContext)
      for (let k = start; k <= end; k += 1) {
        visible[k] = true
      }
    }
  }

  const hunks: BlockDiffHunk[] = []
  let foldSeq = 0
  let i = 0

  while (i < entries.length) {
    if (visible[i]) {
      hunks.push(entries[i])
      i += 1
      continue
    }

    const hiddenBlocks: MarkdownBlock[] = []
    while (i < entries.length && !visible[i]) {
      const entry = entries[i]
      if (entry.kind === 'context') {
        hiddenBlocks.push(entry.block)
      }
      i += 1
    }

    // 仅 1 个未变更块时不折叠，避免“展开 1 个未变更块”反而占同等篇幅
    if (hiddenBlocks.length === 1) {
      hunks.push({ kind: 'context', block: hiddenBlocks[0] })
    } else if (hiddenBlocks.length > 1) {
      foldSeq += 1
      hunks.push({
        kind: 'folded',
        id: `fold-${foldSeq}`,
        count: hiddenBlocks.length,
        blocks: hiddenBlocks,
      })
    }
  }

  return hunks
}

/**
 * 计算两份 Markdown 文档的语义块级 Diff，并折叠远离变更位置的连续未变更块。
 */
export function computeMarkdownBlockDiff(
  before: string,
  after: string,
  contextBlocks = 1,
): MarkdownBlockDiffResult {
  const oldBlocks = splitMarkdownBlocks(before)
  const newBlocks = splitMarkdownBlocks(after)

  if (before === after) {
    return {
      hunks:
        oldBlocks.length > 0
          ? [
              {
                kind: 'folded',
                id: 'fold-all',
                count: oldBlocks.length,
                blocks: oldBlocks,
              },
            ]
          : [],
      addedBlocks: 0,
      removedBlocks: 0,
      modifiedBlocks: 0,
      hasChanges: false,
    }
  }

  return computeBlockDiffFromBlocks(oldBlocks, newBlocks, contextBlocks)
}

/**
 * 基于已解析的语义块列表计算块级 Diff，并折叠远离变更位置的连续未变更块。
 */
export function computeBlockDiffFromBlocks(
  oldBlocks: readonly MarkdownBlock[],
  newBlocks: readonly MarkdownBlock[],
  contextBlocks = 1,
): MarkdownBlockDiffResult {
  const ops = computeLcsOps(
    oldBlocks,
    newBlocks,
    sameMarkdownBlock,
    MAX_DIFF_MATRIX_CELLS,
  )

  if (!ops) {
    const fallbackEntries: BlockDiffEntry[] = [
      ...oldBlocks.slice(0, 60).map(block => ({ kind: 'remove' as const, block })),
      ...newBlocks.slice(0, 60).map(block => ({ kind: 'add' as const, block })),
    ]
    return {
      hunks: fallbackEntries,
      addedBlocks: newBlocks.length,
      removedBlocks: oldBlocks.length,
      modifiedBlocks: 0,
      hasChanges: oldBlocks.length > 0 || newBlocks.length > 0,
      truncated: oldBlocks.length > 60 || newBlocks.length > 60,
    }
  }

  let formatOnlyBlocks = 0
  const rawEntries: BlockDiffEntry[] = ops.map(op => {
    if (op.kind === 'context') {
      const oldBlock = oldBlocks[op.oldIndex]
      const newBlock = newBlocks[op.newIndex]
      if (oldBlock.raw !== newBlock.raw) {
        formatOnlyBlocks += 1
        return { kind: 'format', oldBlock, newBlock }
      }
      return { kind: 'context', block: newBlock }
    }
    if (op.kind === 'remove') {
      return { kind: 'remove', block: oldBlocks[op.oldIndex] }
    }
    return { kind: 'add', block: newBlocks[op.newIndex] }
  })

  const { entries, addedBlocks, removedBlocks, modifiedBlocks } =
    pairModifiedEntries(rawEntries)
  const hasChanges = addedBlocks > 0 || removedBlocks > 0 || modifiedBlocks > 0
  const hasAnyVisibleDiff = hasChanges || formatOnlyBlocks > 0

  const hunks = hasAnyVisibleDiff
    ? foldContextHunks(entries, contextBlocks)
    : oldBlocks.length > 0
      ? [
          {
            kind: 'folded' as const,
            id: 'fold-all',
            count: oldBlocks.length,
            blocks: [...oldBlocks],
          },
        ]
      : []

  return {
    hunks,
    addedBlocks,
    removedBlocks,
    modifiedBlocks,
    formatOnlyBlocks,
    hasChanges,
  }
}
