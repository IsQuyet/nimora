import type { Blockquote, Paragraph, Root } from 'mdast'
import type { Plugin } from 'unified'
import { visit } from 'unist-util-visit'
import { ALERT_ICON_SHAPES, lucideHastSvg } from './icons'

/** 支持的提示块类型与标题，语法与 GitHub 的 `> [!NOTE]` 一致。 */
export const ALERT_TITLES = {
  note: 'Note',
  tip: 'Tip',
  important: 'Important',
  warning: 'Warning',
  caution: 'Caution',
} as const

type AlertType = keyof typeof ALERT_TITLES

// 标记必须独占引用块第一段的第一行，同一行后面还有文字时按普通引用处理。
const alertMarker = /^\[!(note|tip|important|warning|caution)\][ \t]*(?:\r?\n|$)/i

function convertAlert(node: Blockquote) {
  const paragraph = node.children[0]
  if (paragraph?.type !== 'paragraph') return
  const text = paragraph.children[0]
  if (text?.type !== 'text') return
  const match = alertMarker.exec(text.value)
  if (!match) return

  const type = match[1].toLowerCase() as AlertType
  text.value = text.value.slice(match[0].length)
  if (text.value === '') paragraph.children.shift()
  if (paragraph.children.length === 0) node.children.shift()

  const title: Paragraph = {
    type: 'paragraph',
    children: [{ type: 'text', value: ALERT_TITLES[type] }],
    data: {
      hProperties: { className: ['markdown-alert-title'] },
      hChildren: [
        lucideHastSvg(16, ALERT_ICON_SHAPES[type]),
        { type: 'text', value: ALERT_TITLES[type] },
      ],
    },
  }
  node.children.unshift(title)
  node.data = {
    ...node.data,
    hName: 'div',
    hProperties: { className: ['markdown-alert', `markdown-alert-${type}`], role: 'note' },
  }
}

/** 把 `> [!NOTE]` 等引用块转换为带类型样式的提示块，其他引用保持不变。 */
export const remarkAlerts: Plugin<[], Root> = () => tree => {
  visit(tree, 'blockquote', convertAlert)
}
