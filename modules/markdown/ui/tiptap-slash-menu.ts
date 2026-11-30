'use client'

import type { Editor } from '@tiptap/core'
import type { EditorState } from '@tiptap/pm/state'
import type { Messages } from '@/lib/i18n'

export type TiptapSlashCommandItem = {
  id: string
  label: string
  keywords: string
  hint: string
  execute: (editor: Editor, range?: { from: number; to: number }) => void
}

export type SlashMatch = {
  from: number
  to: number
  query: string
}

export type SlashCommandOptions = {
  onInsertImage?: () => void
}

/**
 * 识别当前可输入文本块中光标前的 `/` 块命令触发串；代码块内不触发。
 */
export function getTiptapSlashMatch(state: EditorState): SlashMatch | null {
  const { empty, $from } = state.selection
  if (!empty || !$from.parent.isTextblock || $from.parent.type.name === 'codeBlock') {
    return null
  }
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\n', '\uFFFC')
  const match = /(?:^|\s)\/([a-z0-9_-]*)$/i.exec(textBefore)
  if (!match) return null

  const slashOffset = textBefore.lastIndexOf('/')
  return {
    from: $from.start() + slashOffset,
    to: $from.pos,
    query: match[1].toLowerCase(),
  }
}

function nextFootnoteId(editor: Editor): string {
  const used = new Set<string>()
  editor.state.doc.descendants(node => {
    if (node.type.name === 'footnoteRef' || node.type.name === 'footnoteDefinition') {
      const id = String(node.attrs.identifier ?? '').trim()
      if (id) used.add(id)
    }
    return true
  })
  let candidate = 1
  while (used.has(String(candidate))) {
    candidate += 1
  }
  return String(candidate)
}

function deleteSlashRange(editor: Editor, range?: { from: number; to: number }) {
  const chain = editor.chain().focus()
  return range ? chain.deleteRange(range) : chain
}

export function buildTiptapSlashCommands(
  t: Messages,
  options?: SlashCommandOptions,
): TiptapSlashCommandItem[] {
  const items: TiptapSlashCommandItem[] = [
    {
      id: 'h2',
      label: t.editor.heading2,
      keywords: 'h2 heading title 标题 二级标题',
      hint: '##',
      execute: (editor, range) => {
        deleteSlashRange(editor, range).setHeading({ level: 2 }).run()
      },
    },
    {
      id: 'h3',
      label: t.editor.heading3,
      keywords: 'h3 subheading heading 三级标题',
      hint: '###',
      execute: (editor, range) => {
        deleteSlashRange(editor, range).setHeading({ level: 3 }).run()
      },
    },
    {
      id: 'bullet',
      label: t.editor.bulletList,
      keywords: 'bullet list ul 无序列表 列表',
      hint: '-',
      execute: (editor, range) => {
        deleteSlashRange(editor, range).toggleBulletList().run()
      },
    },
    {
      id: 'ordered',
      label: t.editor.orderedList,
      keywords: 'ordered list ol numbered 有序列表 编号',
      hint: '1.',
      execute: (editor, range) => {
        deleteSlashRange(editor, range).toggleOrderedList().run()
      },
    },
    {
      id: 'task',
      label: t.editor.taskList,
      keywords: 'task todo checkbox checklist 任务 清单',
      hint: '- [ ]',
      execute: (editor, range) => {
        deleteSlashRange(editor, range).toggleTaskList().run()
      },
    },
    {
      id: 'quote',
      label: t.editor.quote,
      keywords: 'quote blockquote 引用',
      hint: '>',
      execute: (editor, range) => {
        deleteSlashRange(editor, range).toggleBlockquote().run()
      },
    },
    {
      id: 'callout',
      label: t.editor.calloutNote,
      keywords: 'alert callout note tip warning 提示 卡片',
      hint: '[!NOTE]',
      execute: (editor, range) => {
        deleteSlashRange(editor, range)
          .insertContent({
            type: 'githubAlert',
            attrs: { alertType: 'note' },
            content: [{ type: 'paragraph' }],
          })
          .run()
      },
    },
    {
      id: 'code',
      label: t.editor.codeBlock,
      keywords: 'code pre fenced 代码块',
      hint: '```',
      execute: (editor, range) => {
        deleteSlashRange(editor, range).setCodeBlock({ language: 'ts' }).run()
      },
    },
    {
      id: 'table',
      label: t.editor.table,
      keywords: 'table grid 表格',
      hint: '| |',
      execute: (editor, range) => {
        deleteSlashRange(editor, range).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
      },
    },
    {
      id: 'math',
      label: t.editor.mathBlock,
      keywords: 'math katex latex formula 公式 数学',
      hint: '$$',
      execute: (editor, range) => {
        deleteSlashRange(editor, range)
          .insertContent([
            { type: 'blockMath', attrs: { latex: 'E = mc^2' } },
            { type: 'paragraph' },
          ])
          .run()
      },
    },
    {
      id: 'mermaid',
      label: t.editor.mermaidBlock,
      keywords: 'mermaid diagram chart flowchart 图表 流程图',
      hint: 'mermaid',
      execute: (editor, range) => {
        deleteSlashRange(editor, range)
          .insertContent({
            type: 'codeBlock',
            attrs: { language: 'mermaid' },
            content: [{ type: 'text', text: 'flowchart LR\n  A[Start] --> B[End]' }],
          })
          .run()
      },
    },
    {
      id: 'footnote',
      label: t.editor.footnote,
      keywords: 'footnote ref note 注脚 脚注',
      hint: '[^1]',
      execute: (editor, range) => {
        const identifier = nextFootnoteId(editor)
        const docEndBefore = editor.state.doc.content.size
        deleteSlashRange(editor, range)
          .insertContent({ type: 'footnoteRef', attrs: { identifier } })
          .insertContentAt(docEndBefore, {
            type: 'footnoteDefinition',
            attrs: { identifier },
            content: [{ type: 'paragraph' }],
          })
          .run()
        // 把光标聚焦到刚追加的文末注脚空段落中，方便直接继续键入注解文本
        const focusPos = Math.max(1, editor.state.doc.content.size - 2)
        editor.commands.setTextSelection(focusPos)
      },
    },
    {
      id: 'divider',
      label: t.editor.divider,
      keywords: 'hr divider line rule 分割线',
      hint: '---',
      execute: (editor, range) => {
        deleteSlashRange(editor, range).setHorizontalRule().run()
      },
    },
  ]

  if (options?.onInsertImage) {
    const triggerImage = options.onInsertImage
    items.splice(6, 0, {
      id: 'image',
      label: t.editor.insertBlock === 'Insert' ? t.editor.imageBlock : t.editor.imageBlock,
      keywords: 'image photo media img upload 图片 上传 插图',
      hint: '![]',
      execute: (editor, range) => {
        deleteSlashRange(editor, range).run()
        triggerImage()
      },
    })
  }

  return items
}
