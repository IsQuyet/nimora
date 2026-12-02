export type DraftPatchEdit = {
  target: string
  replacement: string
}

export type ApplyDraftPatchesResult =
  | {
      ok: true
      body: string
      appliedCount: number
    }
  | {
      ok: false
      code: 'empty_edits' | 'empty_target' | 'not_found' | 'ambiguous' | 'overlap'
      editIndex?: number
      matchCount?: number
      message: string
    }

function normalizeNewlines(value: string): string {
  return value.replace(/\r\n?/g, '\n')
}

function findAllOccurrences(haystack: string, needle: string): number[] {
  const positions: number[] = []
  if (!needle) return positions
  let fromIndex = 0
  while (fromIndex <= haystack.length - needle.length) {
    const found = haystack.indexOf(needle, fromIndex)
    if (found === -1) break
    positions.push(found)
    fromIndex = found + 1
  }
  return positions
}

/**
 * 原子化局部片段补丁应用器（精简 1A 方案）：
 * 1. 先将正文与所有 `target`/`replacement` 的换行符统一规范化为 `\n`；
 * 2. 预检全部补丁：每条 `target` 必须在原文中精确且唯一命中（出现次数 === 1），且各命中区间互不重叠；
 * 3. 全部校验通过后再按逆序一次性原子替换，杜绝半截写入或串改相邻段落。
 */
export function applyDraftBodyPatches(
  originalBody: string,
  edits: ReadonlyArray<DraftPatchEdit>,
): ApplyDraftPatchesResult {
  if (edits.length === 0) {
    return {
      ok: false,
      code: 'empty_edits',
      message: '至少需要提供 1 条局部替换补丁（edits）。',
    }
  }

  const normalizedBody = normalizeNewlines(originalBody)
  const spans: Array<{
    start: number
    end: number
    replacement: string
    editIndex: number
  }> = []

  for (let index = 0; index < edits.length; index += 1) {
    const target = normalizeNewlines(edits[index].target)
    const replacement = normalizeNewlines(edits[index].replacement)
    if (!target) {
      return {
        ok: false,
        code: 'empty_target',
        editIndex: index,
        message: `第 ${index + 1} 条补丁的 target 不能为空。`,
      }
    }

    const occurrences = findAllOccurrences(normalizedBody, target)
    if (occurrences.length === 0) {
      return {
        ok: false,
        code: 'not_found',
        editIndex: index,
        matchCount: 0,
        message: `第 ${index + 1} 条补丁未在当前草稿中找到精确匹配的 target，请先调用 read_post_draft 核对原文并确认最小唯一上下文（建议 20~60 字）。`,
      }
    }
    if (occurrences.length > 1) {
      return {
        ok: false,
        code: 'ambiguous',
        editIndex: index,
        matchCount: occurrences.length,
        message: `第 ${index + 1} 条补丁的 target 在草稿中命中了 ${occurrences.length} 处（不唯一），请补充前后上下文使其仅命中 1 处。`,
      }
    }

    spans.push({
      start: occurrences[0],
      end: occurrences[0] + target.length,
      replacement,
      editIndex: index,
    })
  }

  const sortedAsc = [...spans].sort((a, b) => a.start - b.start)
  for (let i = 1; i < sortedAsc.length; i += 1) {
    const prev = sortedAsc[i - 1]
    const curr = sortedAsc[i]
    if (prev.end > curr.start) {
      return {
        ok: false,
        code: 'overlap',
        editIndex: curr.editIndex,
        message: `第 ${prev.editIndex + 1} 条与第 ${curr.editIndex + 1} 条补丁的命中区间存在重叠，请合并为单条替换后重试。`,
      }
    }
  }

  let nextBody = normalizedBody
  for (let i = sortedAsc.length - 1; i >= 0; i -= 1) {
    const span = sortedAsc[i]
    nextBody = `${nextBody.slice(0, span.start)}${span.replacement}${nextBody.slice(span.end)}`
  }

  return {
    ok: true,
    body: nextBody,
    appliedCount: spans.length,
  }
}
