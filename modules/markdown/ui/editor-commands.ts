import { keymap, type EditorView } from '@codemirror/view'

/**
 * Source 纯源码模式下的 CodeMirror 格式化快捷键工具集。
 */
export function toggleInlineWrap(view: EditorView, delimiter: string, placeholder: string): boolean {
  const { from, to, empty } = view.state.selection.main
  const selected = empty ? placeholder : view.state.doc.sliceString(from, to)
  const len = delimiter.length
  const before = from >= len ? view.state.doc.sliceString(from - len, from) : ''
  const after = to + len <= view.state.doc.length ? view.state.doc.sliceString(to, to + len) : ''

  if (!empty && before === delimiter && after === delimiter) {
    view.dispatch({
      changes: { from: from - len, to: to + len, insert: selected },
      selection: { anchor: from - len, head: to - len },
      userEvent: 'input',
    })
  } else {
    const insert = `${delimiter}${selected}${delimiter}`
    view.dispatch({
      changes: { from, to, insert },
      selection: empty
        ? { anchor: from + len, head: from + len + placeholder.length }
        : { anchor: from + len, head: from + len + selected.length },
      userEvent: 'input',
    })
  }
  view.focus()
  return true
}

export function insertLinkTemplate(view: EditorView): boolean {
  const { from, to, empty } = view.state.selection.main
  const label = empty ? 'link text' : view.state.doc.sliceString(from, to)
  const insert = `[${label}](https://)`
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + label.length + 3, head: from + insert.length - 1 },
    userEvent: 'input',
  })
  view.focus()
  return true
}

export const markdownFormattingKeymap = keymap.of([
  { key: 'Mod-b', run: view => toggleInlineWrap(view, '**', 'bold') },
  { key: 'Mod-i', run: view => toggleInlineWrap(view, '*', 'italic') },
  { key: 'Mod-Shift-s', run: view => toggleInlineWrap(view, '~~', 'text') },
  { key: 'Mod-e', run: view => toggleInlineWrap(view, '`', 'code') },
  { key: 'Mod-k', run: insertLinkTemplate },
])
