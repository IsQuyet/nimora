import { describe, expect, it } from 'vitest'
import { computeBalancedRowSpans } from './balanced-grid'

describe('12 列均衡分行排布算法', () => {
  it('空列表返回空数组', () => {
    expect(computeBalancedRowSpans(0, 3)).toEqual([])
  })

  it('上限 3 列时消除右侧空洞且在 count >= 2 时不产生末行孤卡', () => {
    expect(computeBalancedRowSpans(1, 3)).toEqual([12])
    expect(computeBalancedRowSpans(2, 3)).toEqual([6, 6])
    expect(computeBalancedRowSpans(3, 3)).toEqual([4, 4, 4])
    expect(computeBalancedRowSpans(4, 3)).toEqual([6, 6, 6, 6])
    expect(computeBalancedRowSpans(5, 3)).toEqual([4, 4, 4, 6, 6])
    expect(computeBalancedRowSpans(6, 3)).toEqual([4, 4, 4, 4, 4, 4])
    expect(computeBalancedRowSpans(7, 3)).toEqual([4, 4, 4, 6, 6, 6, 6])
    expect(computeBalancedRowSpans(8, 3)).toEqual([4, 4, 4, 4, 4, 4, 6, 6])
    expect(computeBalancedRowSpans(9, 3)).toEqual([4, 4, 4, 4, 4, 4, 4, 4, 4])
  })

  it('上限 2 列与 4 列同样严格按 12 的约数满行排布', () => {
    expect(computeBalancedRowSpans(1, 2)).toEqual([12])
    expect(computeBalancedRowSpans(2, 2)).toEqual([6, 6])
    expect(computeBalancedRowSpans(3, 2)).toEqual([6, 6, 12])
    expect(computeBalancedRowSpans(4, 2)).toEqual([6, 6, 6, 6])

    expect(computeBalancedRowSpans(4, 4)).toEqual([3, 3, 3, 3])
    expect(computeBalancedRowSpans(5, 4)).toEqual([4, 4, 4, 6, 6])
    expect(computeBalancedRowSpans(7, 4)).toEqual([3, 3, 3, 3, 4, 4, 4])
    expect(computeBalancedRowSpans(8, 4)).toEqual([3, 3, 3, 3, 3, 3, 3, 3])
  })
})
