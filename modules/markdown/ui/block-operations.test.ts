// @vitest-environment jsdom
import { Editor } from '@tiptap/core'
import { Markdown } from '@tiptap/markdown'
import { TableKit } from '@tiptap/extension-table'
import StarterKit from '@tiptap/starter-kit'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { TiptapDiffGutter } from './tiptap-diff-gutter'
import { resolveTopLevelBlockDomEntries } from './block-handle'
import {
  deleteTopLevelBlock,
  duplicateTopLevelBlock,
  insertParagraphBelowTopLevelBlock,
  listTopLevelBlocks,
  moveTopLevelBlock,
} from './block-operations'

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

function createEditorWithBlocks(markdown: string) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  editor = new Editor({
    element: el,
    extensions: [
      StarterKit.configure({ trailingNode: false }),
      Markdown.configure({ markedOptions: { gfm: true } }),
      TableKit.configure({ table: { resizable: false } }),
    ],
    content: markdown,
    contentType: 'markdown',
  })
  return editor
}

afterEach(() => {
  editor?.destroy()
  editor = null
  document.body.innerHTML = ''
})

describe('block-operations 顶级块拖拽重排与快捷管理', () => {
  it('支持单次原子事务上下拖拽移动任意顶级块，并支持一步 Ctrl+Z 撤销', () => {
    const ed = createEditorWithBlocks([
      'First paragraph',
      '',
      '```ts\nconst a = 1\n```',
      '',
      '| H1 | H2 |\n| --- | --- |\n| 1 | 2 |',
    ].join('\n'))

    expect(listTopLevelBlocks(ed.state.doc).map(b => b.typeName)).toEqual([
      'paragraph',
      'codeBlock',
      'table',
    ])

    // 把底部表格（index 2）拖到最前面（gap 0）
    expect(moveTopLevelBlock(ed, 2, 0)).toBe(true)
    expect(listTopLevelBlocks(ed.state.doc).map(b => b.typeName)).toEqual([
      'table',
      'paragraph',
      'codeBlock',
    ])

    // 把顶部表格（index 0）拖到代码块之后（gap 3）
    expect(moveTopLevelBlock(ed, 0, 3)).toBe(true)
    expect(listTopLevelBlocks(ed.state.doc).map(b => b.typeName)).toEqual([
      'paragraph',
      'codeBlock',
      'table',
    ])

    // 落点不变时返回 false，不产生空事务
    expect(moveTopLevelBlock(ed, 1, 1)).toBe(false)
    expect(moveTopLevelBlock(ed, 1, 2)).toBe(false)

    // 一步撤销回到上一次排序
    ed.commands.undo()
    expect(listTopLevelBlocks(ed.state.doc).map(b => b.typeName)).toEqual([
      'table',
      'paragraph',
      'codeBlock',
    ])
  })

  it('支持复制块、删除块（含唯一块兜底为空段）与在下方插入空段落', () => {
    const ed = createEditorWithBlocks('Alpha\n\nBeta')

    expect(duplicateTopLevelBlock(ed, 0)).toBe(true)
    expect(listTopLevelBlocks(ed.state.doc)).toHaveLength(3)

    expect(deleteTopLevelBlock(ed, 1)).toBe(true)
    expect(listTopLevelBlocks(ed.state.doc)).toHaveLength(2)

    expect(insertParagraphBelowTopLevelBlock(ed, 0)).toBe(true)
    expect(listTopLevelBlocks(ed.state.doc)).toHaveLength(3)

    // 连续删到仅剩 1 个块再删除，必须保留可编辑空段落
    expect(deleteTopLevelBlock(ed, 2)).toBe(true)
    expect(deleteTopLevelBlock(ed, 1)).toBe(true)
    expect(deleteTopLevelBlock(ed, 0)).toBe(true)
    const remaining = listTopLevelBlocks(ed.state.doc)
    expect(remaining).toHaveLength(1)
    expect(remaining[0].typeName).toBe('paragraph')
  })

  it('开启 Diff Gutter 并在首次拖拽产生删除红线 widget 后，resolveTopLevelBlockDomEntries 仍与真实块下标精确对齐不偏移 +1', () => {
    const baseline = 'Block A\n\nBlock B\n\nBlock C\n\nBlock D'
    const el = document.createElement('div')
    document.body.appendChild(el)
    editor = new Editor({
      element: el,
      extensions: [
        StarterKit.configure({ trailingNode: false }),
        Markdown.configure({ markedOptions: { gfm: true } }),
        TiptapDiffGutter.configure({ baseline, enabled: true }),
      ],
      content: baseline,
      contentType: 'markdown',
    })

    // 第一次把 Block A（0）拖到 C 和 D 之间（gap 3），会在顶部产生删除红线 Decoration.widget
    expect(moveTopLevelBlock(editor, 0, 3)).toBe(true)
    expect(editor.view.dom.querySelector('[data-diff-gutter="delete"]')).not.toBeNull()
    expect(editor.view.dom.children.length).toBeGreaterThan(listTopLevelBlocks(editor.state.doc).length)

    // 即使 .ProseMirror 多了删除挂件子元素，解析出的真实块下标与 DOM 文本仍 1:1 严格对齐
    const entries = resolveTopLevelBlockDomEntries(editor)
    expect(entries.map(item => ({ index: item.index, text: item.element.textContent }))).toEqual([
      { index: 0, text: 'Block B' },
      { index: 1, text: 'Block C' },
      { index: 2, text: 'Block A' },
      { index: 3, text: 'Block D' },
    ])
  })
})
