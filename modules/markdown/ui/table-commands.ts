'use client'

import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { isInTable, selectedRect, TableMap } from '@tiptap/pm/tables'

function focusTableCell(editor: Editor, tablePos: number, targetRow: number, targetCol: number): boolean {
  const { state, view } = editor
  const tableNode = state.doc.nodeAt(tablePos)
  if (!tableNode || tableNode.type.name !== 'table') return false

  const map = TableMap.get(tableNode)
  if (map.height === 0 || map.width === 0) return false

  const row = Math.max(0, Math.min(targetRow, map.height - 1))
  const col = Math.max(0, Math.min(targetCol, map.width - 1))
  const cellOffset = map.map[row * map.width + col]
  if (typeof cellOffset !== 'number') return false

  const cellPos = tablePos + 1 + cellOffset
  const innerPos = Math.min(cellPos + 1, state.doc.content.size)
  const selection = TextSelection.near(state.doc.resolve(innerPos), 1)
  view.dispatch(state.tr.setSelection(selection).scrollIntoView())
  view.focus()
  return true
}

/** 在当前行下方插入新行，并自动将光标移入新行同列单元格。 */
export function addRowAfterSmart(editor: Editor): boolean {
  if (!isInTable(editor.state)) return false
  const rect = selectedRect(editor.state)
  const tablePos = rect.tableStart - 1
  if (!editor.chain().focus().addRowAfter().run()) return false
  return focusTableCell(editor, tablePos, rect.bottom, rect.left)
}

/** 在当前列右侧插入新列，并自动将光标移入当前行新插入的右侧空列。 */
export function addColumnAfterSmart(editor: Editor): boolean {
  if (!isInTable(editor.state)) return false
  const rect = selectedRect(editor.state)
  const tablePos = rect.tableStart - 1
  if (!editor.chain().focus().addColumnAfter().run()) return false
  return focusTableCell(editor, tablePos, rect.top, rect.right)
}

/** 删除当前行，并保持光标在同列的下一行（若删末行则落入上一行），避免跳出表格。 */
export function deleteRowSmart(editor: Editor): boolean {
  if (!isInTable(editor.state)) return false
  const rect = selectedRect(editor.state)
  const tablePos = rect.tableStart - 1
  const remainingRows = rect.map.height - (rect.bottom - rect.top)
  if (remainingRows <= 0) return false
  if (!editor.chain().focus().deleteRow().run()) return false
  return focusTableCell(editor, tablePos, Math.min(rect.top, remainingRows - 1), rect.left)
}

/** 删除当前列，并保持光标在同行的右侧列（若删末列则落入左侧列），避免跳出表格。 */
export function deleteColumnSmart(editor: Editor): boolean {
  if (!isInTable(editor.state)) return false
  const rect = selectedRect(editor.state)
  const tablePos = rect.tableStart - 1
  const remainingCols = rect.map.width - (rect.right - rect.left)
  if (remainingCols <= 0) return false
  if (!editor.chain().focus().deleteColumn().run()) return false
  return focusTableCell(editor, tablePos, rect.top, Math.min(rect.left, remainingCols - 1))
}
