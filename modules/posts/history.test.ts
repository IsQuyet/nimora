import { describe, expect, it } from 'vitest'
import { rollbackVersionSchema, versionHistoryQuerySchema } from './history'

const V1 = '019b1234-5678-7890-abcd-123456789ab1'
const V2 = '019b1234-5678-7890-abcd-123456789ab2'

describe('版本历史契约', () => {
  it('历史查询仅接受合法 UUID 作为 versionId / baseVersionId', () => {
    expect(versionHistoryQuerySchema.parse({})).toEqual({})
    expect(versionHistoryQuerySchema.parse({ versionId: V1, baseVersionId: V2 })).toEqual({
      versionId: V1,
      baseVersionId: V2,
    })
    for (const value of ['', '1', 'not-a-uuid', [V1]]) {
      expect(versionHistoryQuerySchema.safeParse({ versionId: value }).success).toBe(false)
      expect(versionHistoryQuerySchema.safeParse({ baseVersionId: value }).success).toBe(false)
    }
  })

  it('截断回退命令明确绑定目标版本、当前版本与正整数写代次', () => {
    expect(
      rollbackVersionSchema.parse({
        targetVersionId: V1,
        expectedVersionId: V2,
        expectedWriteGeneration: 3,
      }),
    ).toEqual({
      targetVersionId: V1,
      expectedVersionId: V2,
      expectedWriteGeneration: 3,
    })
    for (const input of [
      { targetVersionId: V1, expectedVersionId: V2 },
      { targetVersionId: V1, expectedVersionId: V2, expectedWriteGeneration: 0 },
      { targetVersionId: 'bad', expectedVersionId: V2, expectedWriteGeneration: 1 },
      { targetVersionId: V1, expectedVersionId: V2, expectedWriteGeneration: 1, extra: true },
    ]) {
      expect(rollbackVersionSchema.safeParse(input).success).toBe(false)
    }
  })
})
