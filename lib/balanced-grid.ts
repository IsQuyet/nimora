export const BALANCED_GRID_MAX_COLS = [1, 2, 3, 4] as const
export type BalancedGridMaxCols = (typeof BALANCED_GRID_MAX_COLS)[number]

/** 12 列网格下单个卡片可占据的列宽（均为 12 的约数）。 */
export type GridColSpan12 = 3 | 4 | 6 | 12

/**
 * 12 列均衡分行排布算法：
 * 将 `count` 个条目尽量均匀地分配到 `Math.ceil(count / maxCols)` 行，
 * 让每行项数恒落在 `{1, 2, 3, 4}`（全为 12 的约数），既消除右侧空洞又杜绝 `count >= 2` 时的末行孤卡。
 */
export function computeBalancedRowSpans(
  count: number,
  maxCols: BalancedGridMaxCols = 3,
): GridColSpan12[] {
  if (count <= 0) return []
  const clampedMax = Math.min(Math.max(Math.trunc(maxCols), 1), 4) as BalancedGridMaxCols
  const rows = Math.ceil(count / clampedMax)
  const basePerRow = Math.floor(count / rows)
  const extraRows = count % rows

  const spans: GridColSpan12[] = []
  for (let row = 0; row < rows; row++) {
    const itemsInRow = row < extraRows ? basePerRow + 1 : basePerRow
    const span = (12 / itemsInRow) as GridColSpan12
    for (let i = 0; i < itemsInRow; i++) {
      spans.push(span)
    }
  }
  return spans
}

/** 静态完整 Tailwind 类名映射，确保 Tailwind v4 扫描器完整收录。 */
export const SM_COL_SPAN_CLASS: Record<GridColSpan12, string> = {
  3: 'sm:col-span-3',
  4: 'sm:col-span-4',
  6: 'sm:col-span-6',
  12: 'sm:col-span-12',
}

export const MD_COL_SPAN_CLASS: Record<GridColSpan12, string> = {
  3: 'md:col-span-3',
  4: 'md:col-span-4',
  6: 'md:col-span-6',
  12: 'md:col-span-12',
}
