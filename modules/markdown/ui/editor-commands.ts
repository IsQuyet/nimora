import { redo, undo } from '@codemirror/commands'
import { keymap, type EditorView } from '@codemirror/view'
import type { Messages } from '@/lib/i18n'

export type SlashCommandItem = {
  id: string
  label: string
  keywords: string
  hint: string
  execute: (view: EditorView, range?: { from: number; to: number }) => void
}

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

export function setLineHeading(view: EditorView, level: 0 | 1 | 2 | 3): boolean {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const current = line.text
  const stripped = current.replace(/^#{1,6}[ \t]*/, '')
  const prefix = level > 0 ? `${'#'.repeat(level)} ` : ''
  const next = `${prefix}${stripped}`
  const delta = next.length - current.length
  const nextAnchor = Math.max(line.from, Math.min(line.from + next.length, view.state.selection.main.head + delta))

  view.dispatch({
    changes: { from: line.from, to: line.to, insert: next },
    selection: { anchor: nextAnchor },
    userEvent: 'input',
  })
  view.focus()
  return true
}

export function toggleLinePrefix(view: EditorView, prefix: string): boolean {
  const line = view.state.doc.lineAt(view.state.selection.main.head)
  const hasPrefix = line.text.startsWith(prefix)
  const next = hasPrefix ? line.text.slice(prefix.length) : `${prefix}${line.text}`
  const delta = next.length - line.text.length
  const nextAnchor = Math.max(line.from, Math.min(line.from + next.length, view.state.selection.main.head + delta))

  view.dispatch({
    changes: { from: line.from, to: line.to, insert: next },
    selection: { anchor: nextAnchor },
    userEvent: 'input',
  })
  view.focus()
  return true
}

export function insertBlockTemplate(
  view: EditorView,
  snippet: string,
  cursorOffset: number,
  replaceRange?: { from: number; to: number },
): boolean {
  const target = replaceRange ?? {
    from: view.state.selection.main.from,
    to: view.state.selection.main.to,
  }
  const line = view.state.doc.lineAt(target.from)
  const before = view.state.doc.sliceString(line.from, target.from)
  const needsLeadingNewline = before.trim().length > 0
  const leading = needsLeadingNewline ? '\n\n' : ''
  const insert = `${leading}${snippet}`
  const anchor = target.from + leading.length + cursorOffset

  view.dispatch({
    changes: { from: target.from, to: target.to, insert },
    selection: { anchor },
    userEvent: 'input',
  })
  view.focus()
  return true
}

export function triggerUndo(view: EditorView): boolean {
  const result = undo(view)
  view.focus()
  return result
}

export function triggerRedo(view: EditorView): boolean {
  const result = redo(view)
  view.focus()
  return result
}

export const markdownFormattingKeymap = keymap.of([
  { key: 'Mod-b', run: view => toggleInlineWrap(view, '**', 'bold') },
  { key: 'Mod-i', run: view => toggleInlineWrap(view, '*', 'italic') },
  { key: 'Mod-Shift-s', run: view => toggleInlineWrap(view, '~~', 'text') },
  { key: 'Mod-e', run: view => toggleInlineWrap(view, '`', 'code') },
  { key: 'Mod-k', run: insertLinkTemplate },
])

export function getActiveSlashMatch(view: EditorView): { from: number; to: number; query: string } | null {
  const { main } = view.state.selection
  if (!main.empty) return null
  const line = view.state.doc.lineAt(main.head)
  const beforeCursor = line.text.slice(0, main.head - line.from)
  const match = /^[ \t]*\/([a-z0-9_-]*)$/i.exec(beforeCursor)
  if (!match) return null
  const slashIndex = beforeCursor.lastIndexOf('/')
  return {
    from: line.from + slashIndex,
    to: main.head,
    query: match[1].toLowerCase(),
  }
}

export function buildSlashCommands(t: Messages): SlashCommandItem[] {
  return [
    {
      id: 'h2',
      label: t.editor.heading2,
      keywords: 'h2 heading title 标题 二级标题',
      hint: '##',
      execute: (view, range) => insertBlockTemplate(view, '## ', 3, range),
    },
    {
      id: 'h3',
      label: t.editor.heading3,
      keywords: 'h3 subheading heading 三级标题',
      hint: '###',
      execute: (view, range) => insertBlockTemplate(view, '### ', 4, range),
    },
    {
      id: 'task',
      label: t.editor.taskList,
      keywords: 'task todo checkbox checklist 任务 清单',
      hint: '- [ ]',
      execute: (view, range) => insertBlockTemplate(view, '- [ ] ', 6, range),
    },
    {
      id: 'quote',
      label: t.editor.quote,
      keywords: 'quote blockquote 引用',
      hint: '>',
      execute: (view, range) => insertBlockTemplate(view, '> ', 2, range),
    },
    {
      id: 'callout',
      label: t.editor.calloutNote,
      keywords: 'alert callout note tip warning 提示',
      hint: '[!NOTE]',
      execute: (view, range) => insertBlockTemplate(view, '> [!NOTE]\n> ', 12, range),
    },
    {
      id: 'code',
      label: t.editor.codeBlock,
      keywords: 'code pre fenced 代码块',
      hint: '```',
      execute: (view, range) => insertBlockTemplate(view, '```ts\n\n```', 6, range),
    },
    {
      id: 'table',
      label: t.editor.table,
      keywords: 'table grid 表格',
      hint: '| |',
      execute: (view, range) =>
        insertBlockTemplate(view, '| Column 1 | Column 2 |\n| --- | --- |\n| Value 1 | Value 2 |', 2, range),
    },
    {
      id: 'math',
      label: t.editor.mathBlock,
      keywords: 'math katex latex formula 公式 数学',
      hint: '$$',
      execute: (view, range) => insertBlockTemplate(view, '$$\nE = mc^2\n$$', 3, range),
    },
    {
      id: 'mermaid',
      label: t.editor.mermaidBlock,
      keywords: 'mermaid diagram chart flowchart 图表 流程图',
      hint: 'mermaid',
      execute: (view, range) =>
        insertBlockTemplate(view, '```mermaid\nflowchart LR\n  A[Start] --> B[End]\n```', 11, range),
    },
    {
      id: 'divider',
      label: t.editor.divider,
      keywords: 'hr divider line rule 分割线',
      hint: '---',
      execute: (view, range) => insertBlockTemplate(view, '---\n\n', 5, range),
    },
  ]
}
