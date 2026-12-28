// @vitest-environment jsdom
import { Editor } from '@tiptap/core'
import { Markdown } from '@tiptap/markdown'
import { TableKit } from '@tiptap/extension-table'
import StarterKit from '@tiptap/starter-kit'
import { selectedRect } from '@tiptap/pm/tables'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import {
  addColumnAfterSmart,
  addRowAfterSmart,
  deleteColumnSmart,
  deleteRowSmart,
} from './table-commands'

let editor: Editor | null = null

beforeAll(() => {
  if (typeof Range !== 'undefined') {
    Range.prototype.getClientRects ??= () =>
      ({
        length: 0,
        item: () => null,
        [Symbol.iterator]: function* () {},
      }) as DOMRectList
    Range.prototype.getBoundingClientRect ??= () => new DOMRect(0, 0, 0, 0)
  }
})

function createTableEditor() {
  const el = document.createElement('div')
  document.body.appendChild(el)
  editor = new Editor({
    element: el,
    extensions: [
      StarterKit,
      Markdown.configure({ markedOptions: { gfm: true } }),
      TableKit.configure({ table: { resizable: false } }),
    ],
    content: '| A | B |\n| --- | --- |\n| 1 | 2 |',
    contentType: 'markdown',
  })
  // 将光标放进首行首列（A）
  const firstTextPos = editor.state.doc.textBetween(0, editor.state.doc.content.size).indexOf('A')
  expect(firstTextPos).toBeGreaterThanOrEqual(0)
  editor.commands.focus(4)
  return editor
}

afterEach(() => {
  editor?.destroy()
  editor = null
  document.body.innerHTML = ''
})

describe('table-commands 智能光标迁移', () => {
  it('加行自动进入新行同列，加列自动进入当前行右侧新列，删行删列保持在表格内', () => {
    const ed = createTableEditor()
    expect(selectedRect(ed.state)).toMatchObject({ top: 0, left: 0 })

    // 在第 0 行第 0 列点「+ 列」→ 光标应自动进入 (row=0, col=1)
    expect(addColumnAfterSmart(ed)).toBe(true)
    expect(selectedRect(ed.state)).toMatchObject({ top: 0, left: 1 })
    expect(selectedRect(ed.state).map.width).toBe(3)

    // 在第 0 行第 1 列点「+ 行」→ 光标应自动进入 (row=1, col=1)
    expect(addRowAfterSmart(ed)).toBe(true)
    expect(selectedRect(ed.state)).toMatchObject({ top: 1, left: 1 })
    expect(selectedRect(ed.state).map.height).toBe(3)

    // 删除当前行（第 1 行）→ 光标停留在同列下一行 (row=1, col=1)
    expect(deleteRowSmart(ed)).toBe(true)
    expect(selectedRect(ed.state)).toMatchObject({ top: 1, left: 1 })
    expect(selectedRect(ed.state).map.height).toBe(2)

    // 删除当前列（第 1 列）→ 光标停留在同行右侧列 (row=1, col=1)
    expect(deleteColumnSmart(ed)).toBe(true)
    expect(selectedRect(ed.state)).toMatchObject({ top: 1, left: 1 })
    expect(selectedRect(ed.state).map.width).toBe(2)

    // 删除最后一列（第 1 列）→ 光标回退到左侧列 (row=1, col=0)，绝不跳出表格
    expect(deleteColumnSmart(ed)).toBe(true)
    expect(selectedRect(ed.state)).toMatchObject({ top: 1, left: 0 })
    expect(selectedRect(ed.state).map.width).toBe(1)
  })
})
