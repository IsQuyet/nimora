'use client'

import type { Editor } from '@tiptap/core'
import { closeHistory } from '@tiptap/pm/history'
import type { Node as ProseMirrorNode } from '@tiptap/pm/model'
import { TextSelection } from '@tiptap/pm/state'

export type TopLevelBlockInfo = {
  index: number
  pos: number
  end: number
  nodeSize: number
  typeName: string
}

/** 枚举文档全部顶级块及其 ProseMirror 位置区间。 */
export function listTopLevelBlocks(doc: ProseMirrorNode): TopLevelBlockInfo[] {
  const blocks: TopLevelBlockInfo[] = []
  doc.forEach((child, offset, index) => {
    blocks.push({
      index,
      pos: offset,
      end: offset + child.nodeSize,
      nodeSize: child.nodeSize,
      typeName: child.type.name,
    })
  })
  return blocks
}

/** 查找当前选区所在的顶级块索引。 */
export function findActiveTopLevelBlockIndex(doc: ProseMirrorNode, pos: number): number | null {
  const clamped = Math.max(0, Math.min(pos, doc.content.size))
  const resolved = doc.resolve(clamped)
  if (resolved.depth === 0) {
    // 选区位于文档根部（如 NodeSelection 选中顶级原子节点）
    const blocks = listTopLevelBlocks(doc)
    const found = blocks.find(item => clamped >= item.pos && clamped < item.end)
    return found ? found.index : null
  }
  return resolved.index(0)
}

/**
 * 通过单次原子 ProseMirror 事务将顶级块 `fromIndex` 移动到目标间隙 `targetGapIndex`（0..blockCount）。
 * 支持 Ctrl+Z 一步完整撤销，适用于任意自定义 NodeView（代码块、Mermaid、提示卡片、表格、公式块、图片等）。
 */
export function moveTopLevelBlock(
  editor: Editor,
  fromIndex: number,
  targetGapIndex: number,
): boolean {
  const { state, view } = editor
  const blocks = listTopLevelBlocks(state.doc)
  if (fromIndex < 0 || fromIndex >= blocks.length) return false

  const clampedGap = Math.max(0, Math.min(targetGapIndex, blocks.length))
  // 落点就在原块紧前或紧后，位置不变
  if (clampedGap === fromIndex || clampedGap === fromIndex + 1) return false

  const source = blocks[fromIndex]
  const node = state.doc.child(fromIndex)
  const insertPosBeforeDelete =
    clampedGap < blocks.length ? blocks[clampedGap].pos : state.doc.content.size

  const tr = closeHistory(state.tr)
  tr.delete(source.pos, source.end)
  const mappedInsertPos = tr.mapping.map(insertPosBeforeDelete)
  tr.insert(mappedInsertPos, node)

  const focusPos = Math.min(mappedInsertPos + 1, tr.doc.content.size)
  tr.setSelection(TextSelection.near(tr.doc.resolve(focusPos), 1))
  view.dispatch(closeHistory(tr).scrollIntoView())
  view.focus()
  return true
}

/** 复制指定顶级块并插入到其正下方。 */
export function duplicateTopLevelBlock(editor: Editor, index: number): boolean {
  const { state, view } = editor
  const blocks = listTopLevelBlocks(state.doc)
  if (index < 0 || index >= blocks.length) return false

  const source = blocks[index]
  const cloned = state.doc.child(index).copy(state.doc.child(index).content)
  const tr = closeHistory(state.tr.insert(source.end, cloned))
  const focusPos = Math.min(source.end + 1, tr.doc.content.size)
  tr.setSelection(TextSelection.near(tr.doc.resolve(focusPos), 1))
  view.dispatch(closeHistory(tr).scrollIntoView())
  view.focus()
  return true
}

/** 删除指定顶级块；若是文档唯一块则替换为空段落，确保编辑器始终可继续输入。 */
export function deleteTopLevelBlock(editor: Editor, index: number): boolean {
  const { state, view } = editor
  const blocks = listTopLevelBlocks(state.doc)
  if (index < 0 || index >= blocks.length) return false

  const target = blocks[index]
  const tr = closeHistory(state.tr)
  if (blocks.length === 1) {
    const emptyParagraph = state.schema.nodes.paragraph.create()
    tr.replaceWith(target.pos, target.end, emptyParagraph)
    tr.setSelection(TextSelection.near(tr.doc.resolve(1), 1))
  } else {
    tr.delete(target.pos, target.end)
    const nextPos = Math.min(target.pos, tr.doc.content.size)
    tr.setSelection(TextSelection.near(tr.doc.resolve(nextPos), -1))
  }
  view.dispatch(closeHistory(tr).scrollIntoView())
  view.focus()
  return true
}

/** 在指定顶级块下方插入空段落并将光标定位进去（供左侧 `+` 按钮紧接唤起块菜单）。 */
export function insertParagraphBelowTopLevelBlock(editor: Editor, index: number): boolean {
  const { state, view } = editor
  const blocks = listTopLevelBlocks(state.doc)
  if (index < 0 || index >= blocks.length) return false

  const target = blocks[index]
  const node = state.doc.child(index)
  // 若目标块本身已是空段落，直接聚焦复用，不制造多余空行
  if (node.type.name === 'paragraph' && node.textContent.trim().length === 0) {
    const tr = state.tr.setSelection(TextSelection.near(state.doc.resolve(target.pos + 1), 1))
    view.dispatch(tr.scrollIntoView())
    view.focus()
    return true
  }

  const emptyParagraph = state.schema.nodes.paragraph.create()
  const tr = state.tr.insert(target.end, emptyParagraph)
  tr.setSelection(TextSelection.near(tr.doc.resolve(target.end + 1), 1))
  view.dispatch(tr.scrollIntoView())
  view.focus()
  return true
}
