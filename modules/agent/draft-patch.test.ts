import { describe, expect, it } from 'vitest'
import { applyDraftBodyPatches } from './draft-patch'

describe('局部片段原子补丁应用器（applyDraftBodyPatches）', () => {
  it('统一规范化 CRLF 并原子应用多条互不重叠的唯一局部替换', () => {
    const body = '# 标题\r\n\r\n第一段包含旧结论 ALPHA。\r\n\r\n中间保持不动。\r\n\r\n末尾包含旧指标 BETA。'
    const result = applyDraftBodyPatches(body, [
      { target: '旧指标 BETA。', replacement: '新指标 BETA-2。' },
      { target: '第一段包含旧结论 ALPHA。', replacement: '第一段包含新结论 ALPHA-2。' },
    ])

    expect(result.ok).toBe(true)
    if (!result.ok) throw new Error(result.message)
    expect(result.appliedCount).toBe(2)
    expect(result.body).toBe('# 标题\n\n第一段包含新结论 ALPHA-2。\n\n中间保持不动。\n\n末尾包含新指标 BETA-2。')
  })

  it('未命中、多处命中或区间重叠时原子拒绝，不产生部分修改', () => {
    const body = '段落一：重复词出现。\n\n段落二：重复词出现。\n\n段落三：ABCDEFGH。'

    const notFound = applyDraftBodyPatches(body, [
      { target: '不存在的句子', replacement: '替换' },
    ])
    expect(notFound).toMatchObject({ ok: false, code: 'not_found', editIndex: 0 })

    const ambiguous = applyDraftBodyPatches(body, [
      { target: '重复词出现。', replacement: '替换' },
    ])
    expect(ambiguous).toMatchObject({ ok: false, code: 'ambiguous', editIndex: 0, matchCount: 2 })

    const overlap = applyDraftBodyPatches(body, [
      { target: 'ABCDE', replacement: '123' },
      { target: 'DEFGH', replacement: '456' },
    ])
    expect(overlap).toMatchObject({ ok: false, code: 'overlap' })

    // 自重叠重复子串同样判不唯一
    const selfOverlap = applyDraftBodyPatches('aaaa', [{ target: 'aaa', replacement: 'b' }])
    expect(selfOverlap).toMatchObject({ ok: false, code: 'ambiguous', matchCount: 2 })
  })
})
