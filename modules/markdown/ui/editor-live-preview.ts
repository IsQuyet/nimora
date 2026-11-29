'use client'

import { ensureSyntaxTree, syntaxTree } from '@codemirror/language'
import { StateField, type EditorState, type Range } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view'
import type { SyntaxNode } from '@lezer/common'
import katex from 'katex'
import 'katex/dist/katex.min.css'

const mermaidSvgCache = new Map<string, string>()

function moveSelectionTo(view: EditorView, anchor: number) {
  view.dispatch({
    selection: { anchor },
    scrollIntoView: true,
  })
  view.focus()
}

export class MarkerWidget extends WidgetType {
  constructor(
    readonly text: string,
    readonly className: string,
    readonly ariaLabel?: string,
  ) {
    super()
  }

  eq(other: MarkerWidget) {
    return other.text === this.text && other.className === this.className && other.ariaLabel === this.ariaLabel
  }

  ignoreEvent() {
    return false
  }

  toDOM() {
    const marker = document.createElement('span')
    marker.className = this.className
    marker.textContent = this.text
    if (this.ariaLabel) marker.setAttribute('aria-label', this.ariaLabel)
    else marker.setAttribute('aria-hidden', 'true')
    return marker
  }
}

export class ImagePreviewWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string,
  ) {
    super()
  }

  eq(other: ImagePreviewWidget) {
    return other.src === this.src && other.alt === this.alt
  }

  ignoreEvent() {
    return false
  }

  toDOM() {
    const wrapper = document.createElement('span')
    wrapper.className = 'cm-md-image-preview'
    const image = document.createElement('img')
    image.src = this.src
    image.alt = this.alt
    image.loading = 'lazy'
    image.className = 'cm-md-image-img'
    image.addEventListener('error', () => {
      wrapper.replaceChildren(document.createTextNode(this.alt || this.src))
      wrapper.classList.add('cm-md-image-fallback')
    })
    wrapper.appendChild(image)
    if (this.alt) {
      const caption = document.createElement('span')
      caption.className = 'cm-md-image-caption'
      caption.textContent = this.alt
      wrapper.appendChild(caption)
    }
    return wrapper
  }
}

class CodeLangWidget extends WidgetType {
  constructor(readonly lang: string) {
    super()
  }

  eq(other: CodeLangWidget) {
    return other.lang === this.lang
  }

  ignoreEvent() {
    return false
  }

  toDOM() {
    const badge = document.createElement('span')
    badge.className = 'cm-md-code-lang'
    badge.textContent = this.lang
    badge.setAttribute('aria-hidden', 'true')
    return badge
  }
}

class MathPreviewWidget extends WidgetType {
  constructor(
    readonly expression: string,
    readonly displayMode: boolean,
    readonly editPos: number,
  ) {
    super()
  }

  eq(other: MathPreviewWidget) {
    return other.expression === this.expression && other.displayMode === this.displayMode
  }

  ignoreEvent() {
    return true
  }

  toDOM(view: EditorView) {
    const host = document.createElement(this.displayMode ? 'div' : 'span')
    host.className = this.displayMode ? 'cm-md-math-block' : 'cm-md-math-inline'
    host.title = 'Click to edit LaTeX math'
    host.innerHTML = katex.renderToString(this.expression, {
      displayMode: this.displayMode,
      strict: 'ignore',
      throwOnError: false,
    })
    host.addEventListener('mousedown', event => {
      event.preventDefault()
      moveSelectionTo(view, Math.min(this.editPos, view.state.doc.length))
    })
    return host
  }
}

class MermaidPreviewWidget extends WidgetType {
  constructor(
    readonly source: string,
    readonly editPos: number,
  ) {
    super()
  }

  eq(other: MermaidPreviewWidget) {
    return other.source === this.source
  }

  ignoreEvent() {
    return true
  }

  toDOM(view: EditorView) {
    const wrapper = document.createElement('div')
    wrapper.className = 'cm-md-mermaid-block'
    wrapper.title = 'Click to edit Mermaid source'
    wrapper.addEventListener('mousedown', event => {
      event.preventDefault()
      moveSelectionTo(view, Math.min(this.editPos, view.state.doc.length))
    })

    const isDark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    const theme = isDark ? 'dark' : 'neutral'
    const cacheKey = `${theme}\n${this.source}`
    const cached = mermaidSvgCache.get(cacheKey)
    if (cached) {
      wrapper.innerHTML = cached
      return wrapper
    }

    const fallback = document.createElement('pre')
    fallback.className = 'cm-md-mermaid-fallback'
    fallback.textContent = this.source
    wrapper.appendChild(fallback)

    void (async () => {
      try {
        const { default: mermaid } = await import('mermaid')
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          suppressErrorRendering: true,
          theme,
          fontFamily: 'inherit',
        })
        const renderId = `cm-mermaid-${Math.random().toString(36).slice(2, 10)}`
        const { svg } = await mermaid.render(renderId, this.source)
        mermaidSvgCache.set(cacheKey, svg)
        if (wrapper.isConnected) {
          wrapper.innerHTML = svg
          view.requestMeasure()
        }
      } catch {
        // Keep clean source fallback on invalid syntax or non-DOM test runtimes
      }
    })()

    return wrapper
  }
}

function previewImageUrl(raw: string): string | null {
  const trimmed = raw.trim()
  const unwrapped = trimmed.startsWith('<') && trimmed.endsWith('>') ? trimmed.slice(1, -1).trim() : trimmed
  if (!unwrapped) return null
  if (/^\/media\/[^\s]+$/u.test(unwrapped)) return unwrapped
  try {
    const parsed = new URL(unwrapped)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.href
  } catch {
    return null
  }
  return null
}

function selectionTouchesState(state: EditorState, from: number, to: number) {
  return state.selection.ranges.some(range => (
    range.empty
      ? range.head >= from && range.head <= to
      : range.from < to && range.to > from
  ))
}

function selectionTouches(view: EditorView, from: number, to: number) {
  return selectionTouchesState(view.state, from, to)
}

function selectionTouchesLine(view: EditorView, lineNumber: number) {
  return view.state.selection.ranges.some(range =>
    view.state.doc.lineAt(range.head).number === lineNumber)
}

function addLineRange(
  view: EditorView,
  lines: Map<number, Set<string>>,
  from: number,
  to: number,
  className: string,
) {
  const start = Math.max(from, view.viewport.from)
  const end = Math.min(to, view.viewport.to, view.state.doc.length)
  if (start > end) return

  const first = view.state.doc.lineAt(start).number
  const last = view.state.doc.lineAt(end).number
  for (let number = first; number <= last; number += 1) {
    const lineStart = view.state.doc.line(number).from
    const classes = lines.get(lineStart) ?? new Set<string>()
    classes.add(className)
    lines.set(lineStart, classes)
  }
}

function addLineClass(lines: Map<number, Set<string>>, pos: number, className: string) {
  const classes = lines.get(pos) ?? new Set<string>()
  classes.add(className)
  lines.set(pos, classes)
}

function directChildren(node: SyntaxNode): SyntaxNode[] {
  const result: SyntaxNode[] = []
  for (let child = node.firstChild; child; child = child.nextSibling) result.push(child)
  return result
}

function descendants(node: SyntaxNode): SyntaxNode[] {
  const result: SyntaxNode[] = []
  const visit = (parent: SyntaxNode) => {
    for (let child = parent.firstChild; child; child = child.nextSibling) {
      result.push(child)
      visit(child)
    }
  }
  visit(node)
  return result
}

const ALERT_LINE_PATTERN = /^(?:>\s*)+\[!(note|tip|important|warning|caution)\][ \t]*$/i
const BLOCK_MATH_PATTERN = /^\$\$[ \t]*$/
const INLINE_MATH_PATTERN = /\$\$([^\n$]+?)\$\$/g

function rangesOverlap(excluded: Array<{ from: number; to: number }>, from: number, to: number) {
  return excluded.some(item => from < item.to && to > item.from)
}

const MAX_BLOCK_WIDGET_SCAN_BYTES = 200_000

function buildBlockWidgets(state: EditorState): DecorationSet {
  if (state.doc.length > MAX_BLOCK_WIDGET_SCAN_BYTES) {
    return Decoration.none
  }
  const decorations: Range<Decoration>[] = []
  const excludedRanges: Array<{ from: number; to: number }> = []
  const tree = ensureSyntaxTree(state, state.doc.length, 15) ?? syntaxTree(state)

  tree.iterate({
    enter(nodeRef) {
      const node = nodeRef.node
      if (node.name !== 'FencedCode' && node.name !== 'InlineCode') return true
      excludedRanges.push({ from: node.from, to: node.to })

      if (node.name === 'FencedCode') {
        const codeInfoNode = directChildren(node).find(child => child.name === 'CodeInfo')
        const codeInfo = codeInfoNode ? state.doc.sliceString(codeInfoNode.from, codeInfoNode.to).trim() : ''
        if (codeInfo.toLowerCase() === 'mermaid' && !selectionTouchesState(state, node.from, node.to)) {
          const firstLine = state.doc.lineAt(node.from)
          const lastLine = state.doc.lineAt(node.to)
          if (lastLine.number > firstLine.number + 1) {
            const innerStart = firstLine.to + 1
            const innerEnd = Math.max(innerStart, lastLine.from - 1)
            const diagramSource = state.doc.sliceString(innerStart, innerEnd).trim()
            if (diagramSource) {
              decorations.push(Decoration.replace({
                block: true,
                widget: new MermaidPreviewWidget(diagramSource, innerStart),
              }).range(node.from, node.to))
            }
          }
        }
      }
      return false
    },
  })

  let openMathStartLine: number | null = null
  for (let lineNum = 1; lineNum <= state.doc.lines; lineNum += 1) {
    const line = state.doc.line(lineNum)
    if (rangesOverlap(excludedRanges, line.from, line.to)) {
      openMathStartLine = null
      continue
    }
    if (BLOCK_MATH_PATTERN.test(line.text)) {
      if (openMathStartLine === null) {
        openMathStartLine = lineNum
      } else {
        const startLine = state.doc.line(openMathStartLine)
        const blockFrom = startLine.from
        const blockTo = line.to
        openMathStartLine = null
        if (lineNum > startLine.number + 1 && !selectionTouchesState(state, blockFrom, blockTo)) {
          const expr = state.doc.sliceString(startLine.to + 1, line.from - 1).trim()
          if (expr) {
            decorations.push(Decoration.replace({
              block: true,
              widget: new MathPreviewWidget(expr, true, startLine.to + 1),
            }).range(blockFrom, blockTo))
          }
        }
      }
    }
  }

  return Decoration.set(decorations, true)
}

export const livePreviewBlockField = StateField.define<DecorationSet>({
  create(state) {
    return buildBlockWidgets(state)
  },
  update(value, transaction) {
    if (transaction.docChanged || transaction.selection) {
      return buildBlockWidgets(transaction.state)
    }
    return value
  },
  provide: field => EditorView.decorations.from(field),
})

export function buildLivePreview(view: EditorView): DecorationSet {
  const decorations: Range<Decoration>[] = []
  const lines = new Map<number, Set<string>>()
  const codeExcludedRanges: Array<{ from: number; to: number }> = []

  const hide = (from: number, to: number) => {
    if (from < to) decorations.push(Decoration.replace({}).range(from, to))
  }
  const mark = (from: number, to: number, className: string) => {
    if (from < to) decorations.push(Decoration.mark({ class: className }).range(from, to))
  }
  const widget = (from: number, to: number, text: string, className: string, ariaLabel?: string) => {
    if (from < to) {
      decorations.push(Decoration.replace({
        widget: new MarkerWidget(text, className, ariaLabel),
      }).range(from, to))
    }
  }

  const selectionEnd = view.state.selection.ranges.reduce((end, range) => Math.max(end, range.to), 0)
  const parseTo = Math.max(view.viewport.to, selectionEnd)
  const tree = ensureSyntaxTree(view.state, parseTo, 15) ?? syntaxTree(view.state)

  tree.iterate({
    from: view.viewport.from,
    to: view.viewport.to,
    enter(nodeRef) {
      const node = nodeRef.node
      const name = node.name
      const active = selectionTouches(view, node.from, node.to)

      const heading = /^ATXHeading([1-6])$/.exec(name)
      if (heading) {
        addLineRange(view, lines, node.from, node.to, `cm-md-heading-${heading[1]}`)
        if (!active) {
          for (const child of descendants(node)) {
            if (child.name === 'HeaderMark') hide(child.from, child.to)
          }
        }
      }

      if (name === 'SetextHeading1' || name === 'SetextHeading2') {
        addLineRange(view, lines, node.from, node.to, name === 'SetextHeading1' ? 'cm-md-heading-1' : 'cm-md-heading-2')
        if (!active) {
          for (const child of descendants(node)) {
            if (child.name === 'SetextHeadingMark') hide(child.from, child.to)
          }
        }
      }

      if (name === 'Emphasis' || name === 'StrongEmphasis' || name === 'Strikethrough') {
        const marks = directChildren(node).filter(child =>
          child.name === 'EmphasisMark' || child.name === 'StrikethroughMark')
        if (marks.length >= 2) {
          const contentFrom = marks[0].to
          const contentTo = marks[marks.length - 1].from
          const className = name === 'Emphasis'
            ? 'cm-md-emphasis'
            : name === 'StrongEmphasis' ? 'cm-md-strong' : 'cm-md-strikethrough'
          mark(contentFrom, contentTo, className)
          if (!active) for (const delimiter of marks) hide(delimiter.from, delimiter.to)
        }
      }

      if (name === 'InlineCode') {
        codeExcludedRanges.push({ from: node.from, to: node.to })
        const marks = directChildren(node).filter(child => child.name === 'CodeMark')
        const contentFrom = marks[0]?.to ?? node.from
        const contentTo = marks.at(-1)?.from ?? node.to
        mark(contentFrom, contentTo, 'cm-md-inline-code')
        if (!active) for (const delimiter of marks) hide(delimiter.from, delimiter.to)
      }

      if (name === 'Link') {
        const linkMarks = directChildren(node).filter(child => child.name === 'LinkMark')
        const labelFrom = linkMarks[0]?.to
        const labelTo = linkMarks[1]?.from
        if (labelFrom !== undefined && labelTo !== undefined) mark(labelFrom, labelTo, 'cm-md-link')
        if (!active) {
          for (const child of directChildren(node)) {
            const isLabel = labelFrom !== undefined && labelTo !== undefined
              && child.from >= labelFrom && child.to <= labelTo
            if (!isLabel) hide(child.from, child.to)
          }
        }
      }

      if (name === 'Image') {
        const children = directChildren(node)
        const urlNode = children.find(child => child.name === 'URL')
        const safeSrc = urlNode ? previewImageUrl(view.state.doc.sliceString(urlNode.from, urlNode.to)) : null
        const sameLine = view.state.doc.lineAt(node.from).number === view.state.doc.lineAt(node.to).number
        if (!active && safeSrc !== null && sameLine) {
          const marks = children.filter(child => child.name === 'LinkMark')
          const alt = marks.length >= 2 ? view.state.doc.sliceString(marks[0].to, marks[1].from) : ''
          decorations.push(Decoration.replace({
            widget: new ImagePreviewWidget(safeSrc, alt),
          }).range(node.from, node.to))
        } else {
          mark(node.from, node.to, 'cm-md-image-source')
        }
      }

      if (name === 'Blockquote') {
        const firstLine = view.state.doc.lineAt(node.from)
        const alertMatch = ALERT_LINE_PATTERN.exec(firstLine.text)
        const quoteClass = alertMatch ? `cm-md-alert cm-md-alert-${alertMatch[1].toLowerCase()}` : 'cm-md-blockquote'
        addLineRange(view, lines, node.from, node.to, quoteClass)
        if (!active) {
          for (const child of descendants(node)) {
            if (child.name === 'QuoteMark') hide(child.from, child.to)
          }
          if (alertMatch) {
            const markerIndex = firstLine.text.indexOf('[!')
            if (markerIndex >= 0) {
              const markerFrom = firstLine.from + markerIndex
              const type = alertMatch[1].toUpperCase()
              widget(markerFrom, firstLine.to, type, `cm-md-alert-badge cm-md-alert-badge-${alertMatch[1].toLowerCase()}`)
            }
          }
        }
      }

      if (name === 'BulletList' || name === 'OrderedList') {
        addLineRange(view, lines, node.from, node.to, 'cm-md-list')
      }

      if (name === 'ListMark') {
        const lineNumber = view.state.doc.lineAt(node.from).number
        if (!selectionTouchesLine(view, lineNumber)) {
          const list = node.parent?.parent
          const ordered = list?.name === 'OrderedList'
          const source = view.state.doc.sliceString(node.from, node.to)
          widget(node.from, node.to, ordered ? source : '•', 'cm-md-list-marker')
        }
      }

      if (name === 'TaskMarker') {
        const lineNumber = view.state.doc.lineAt(node.from).number
        if (!selectionTouchesLine(view, lineNumber)) {
          const source = view.state.doc.sliceString(node.from, node.to)
          const complete = source.toLowerCase().includes('x')
          widget(
            node.from,
            node.to,
            complete ? '☑' : '□',
            'cm-md-task-marker',
            complete ? 'Completed task' : 'Incomplete task',
          )
        }
      }

      if (name === 'FencedCode') {
        codeExcludedRanges.push({ from: node.from, to: node.to })
        const codeInfoNode = directChildren(node).find(child => child.name === 'CodeInfo')
        const codeInfo = codeInfoNode ? view.state.doc.sliceString(codeInfoNode.from, codeInfoNode.to).trim() : ''
        const isMermaid = codeInfo.toLowerCase() === 'mermaid'
        if (isMermaid && !active) {
          return false
        }

        const firstLine = view.state.doc.lineAt(node.from)
        const lastLine = view.state.doc.lineAt(node.to)
        addLineRange(view, lines, node.from, node.to, 'cm-md-code-block')
        addLineClass(lines, firstLine.from, 'cm-md-code-block-start')
        addLineClass(lines, lastLine.from, 'cm-md-code-block-end')
        if (!active) {
          for (const child of descendants(node)) {
            if (child.name === 'CodeMark') {
              hide(child.from, child.to)
            } else if (child.name === 'CodeInfo') {
              decorations.push(Decoration.replace({
                widget: new CodeLangWidget(codeInfo || 'code'),
              }).range(child.from, child.to))
            }
          }
        }
      }

      if (name === 'Table') addLineRange(view, lines, node.from, node.to, 'cm-md-table-line')
      if (name === 'TableHeader') mark(node.from, node.to, 'cm-md-table-header')
      if (name === 'TableDelimiter') mark(node.from, node.to, 'cm-md-table-delimiter')
      if (name === 'HorizontalRule') addLineRange(view, lines, node.from, node.to, 'cm-md-horizontal-rule')

      return true
    },
  })

  // Render inline `$$...$$` math and style active `$$` block source lines.
  const firstLineNumber = view.state.doc.lineAt(view.viewport.from).number
  const lastLineNumber = view.state.doc.lineAt(Math.min(view.viewport.to, view.state.doc.length)).number
  const blockMathRanges: Array<{ from: number; to: number }> = []

  const scanStartLine = Math.max(1, firstLineNumber - 40)
  let openMathStartLine: number | null = null
  for (let lineNum = scanStartLine; lineNum <= lastLineNumber; lineNum += 1) {
    const line = view.state.doc.line(lineNum)
    if (rangesOverlap(codeExcludedRanges, line.from, line.to)) {
      openMathStartLine = null
      continue
    }
    if (BLOCK_MATH_PATTERN.test(line.text)) {
      if (openMathStartLine === null) {
        openMathStartLine = lineNum
      } else {
        const startLine = view.state.doc.line(openMathStartLine)
        const blockFrom = startLine.from
        const blockTo = line.to
        openMathStartLine = null
        if (lineNum > startLine.number + 1) {
          blockMathRanges.push({ from: blockFrom, to: blockTo })
          if (selectionTouches(view, blockFrom, blockTo)) {
            addLineRange(view, lines, blockFrom, blockTo, 'cm-md-code-block')
          }
        }
      }
    }
  }

  for (let lineNum = firstLineNumber; lineNum <= lastLineNumber; lineNum += 1) {
    const line = view.state.doc.line(lineNum)
    if (
      rangesOverlap(codeExcludedRanges, line.from, line.to) ||
      rangesOverlap(blockMathRanges, line.from, line.to)
    ) {
      continue
    }
    INLINE_MATH_PATTERN.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = INLINE_MATH_PATTERN.exec(line.text)) !== null) {
      const from = line.from + match.index
      const to = from + match[0].length
      const expr = match[1].trim()
      if (!expr) continue
      if (!selectionTouches(view, from, to)) {
        decorations.push(Decoration.replace({
          widget: new MathPreviewWidget(expr, false, from + 2),
        }).range(from, to))
      } else {
        mark(from, to, 'cm-md-inline-code')
      }
    }
  }

  for (const [from, classes] of lines) {
    decorations.push(Decoration.line({ class: [...classes].join(' ') }).range(from))
  }

  return Decoration.set(decorations, true)
}

export const livePreviewPlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = buildLivePreview(view)
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged) {
        this.decorations = buildLivePreview(update.view)
      }
    }
  },
  { decorations: instance => instance.decorations },
)

export const livePreviewExtensions = [livePreviewBlockField, livePreviewPlugin]

export const editorTheme = EditorView.theme({
  '&': {
    color: 'inherit',
    backgroundColor: 'transparent',
    fontFamily: 'inherit',
    fontSize: '0.9375rem',
  },
  '.cm-scroller': { fontFamily: 'inherit', overflow: 'auto' },
  '.cm-content': { minHeight: '22rem', padding: '0.75rem', caretColor: 'currentColor' },
  '.cm-line': { margin: '0', padding: '0 0.25rem', lineHeight: '1.75rem' },
  '.cm-gutters': { display: 'none' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'currentColor' },
  '.cm-selectionBackground': { backgroundColor: 'Highlight' },
  '.cm-md-heading-1': { paddingTop: '1.25rem', paddingBottom: '0.5rem', fontSize: '1.25rem', fontWeight: '500', lineHeight: '1.4' },
  '.cm-md-heading-2': { paddingTop: '2.25rem', paddingBottom: '0.5rem', fontSize: '1.125rem', fontWeight: '500', lineHeight: '1.5' },
  '.cm-md-heading-3': { paddingTop: '1.25rem', paddingBottom: '0.5rem', fontSize: '1rem', fontWeight: '500' },
  '.cm-md-heading-4, .cm-md-heading-5, .cm-md-heading-6': { paddingTop: '1rem', paddingBottom: '0.5rem', fontSize: '1rem', fontWeight: '500' },
  '.cm-md-emphasis': { fontStyle: 'italic' },
  '.cm-md-strong': { fontWeight: '500' },
  '.cm-md-strikethrough': { textDecoration: 'line-through' },
  '.cm-md-inline-code': {
    borderRadius: '0.25rem',
    backgroundColor: 'var(--muted)',
    padding: '0.1em 0.35em',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.875em',
  },
  '.cm-md-link': { color: 'inherit', textDecoration: 'underline', textUnderlineOffset: '0.2em' },
  '.cm-md-image-source': { color: 'color-mix(in srgb, currentColor 65%, transparent)' },
  '.cm-md-image-preview': {
    display: 'inline-flex',
    flexDirection: 'column',
    gap: '0.375rem',
    maxWidth: '100%',
    margin: '0.5rem 0',
    verticalAlign: 'middle',
  },
  '.cm-md-image-img': {
    display: 'block',
    maxWidth: '100%',
    maxHeight: '24rem',
    borderRadius: '0.5rem',
    border: '1px solid var(--border)',
    backgroundColor: 'var(--muted)',
    objectFit: 'contain',
  },
  '.cm-md-image-caption': {
    fontSize: '0.75rem',
    lineHeight: '1.25',
    color: 'var(--muted-foreground)',
  },
  '.cm-md-image-fallback': {
    fontSize: '0.875rem',
    color: 'var(--muted-foreground)',
    textDecoration: 'underline',
  },
  '.cm-md-blockquote': {
    borderLeft: '2px solid color-mix(in srgb, currentColor 24%, transparent)',
    paddingLeft: '1rem',
    color: 'var(--muted-foreground)',
  },
  '.cm-md-alert': {
    borderLeft: '3px solid var(--muted-foreground)',
    backgroundColor: 'color-mix(in srgb, var(--muted-foreground) 7%, var(--background))',
    paddingLeft: '1rem',
  },
  '.cm-md-alert-important': {
    borderLeftColor: 'var(--foreground)',
    backgroundColor: 'color-mix(in srgb, var(--foreground) 6%, var(--background))',
  },
  '.cm-md-alert-warning, .cm-md-alert-caution': {
    borderLeftColor: 'var(--destructive)',
    backgroundColor: 'color-mix(in srgb, var(--destructive) 8%, var(--background))',
  },
  '.cm-md-alert-badge': {
    display: 'inline-block',
    borderRadius: '0.25rem',
    padding: '0.05rem 0.375rem',
    fontSize: '0.75rem',
    fontWeight: '600',
    letterSpacing: '0.02em',
    color: 'var(--foreground)',
    backgroundColor: 'var(--muted)',
  },
  '.cm-md-alert-badge-warning, .cm-md-alert-badge-caution': {
    color: 'var(--destructive)',
  },
  '.cm-md-list-marker, .cm-md-task-marker': {
    display: 'inline-block',
    minWidth: '1.5rem',
    color: 'color-mix(in srgb, currentColor 65%, transparent)',
    textAlign: 'center',
  },
  '.cm-md-code-block': {
    backgroundColor: 'var(--code)',
    color: 'var(--code-foreground)',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.875rem',
    paddingLeft: '0.875rem',
    paddingRight: '0.875rem',
  },
  '.cm-md-code-block-start': {
    borderTopLeftRadius: '0.5rem',
    borderTopRightRadius: '0.5rem',
    paddingTop: '0.375rem',
  },
  '.cm-md-code-block-end': {
    borderBottomLeftRadius: '0.5rem',
    borderBottomRightRadius: '0.5rem',
    paddingBottom: '0.375rem',
  },
  '.cm-md-code-lang': {
    display: 'inline-block',
    fontSize: '0.75rem',
    color: 'var(--muted-foreground)',
    fontFamily: 'var(--font-mono)',
    textTransform: 'lowercase',
  },
  '.cm-md-math-inline': {
    display: 'inline-block',
    cursor: 'pointer',
    padding: '0 0.15rem',
    verticalAlign: 'middle',
  },
  '.cm-md-math-block': {
    margin: '0.75rem 0',
    padding: '0.5rem 0.75rem',
    borderRadius: '0.5rem',
    border: '1px solid var(--border)',
    backgroundColor: 'var(--background)',
    overflowX: 'auto',
    cursor: 'pointer',
  },
  '.cm-md-mermaid-block': {
    margin: '0.75rem 0',
    padding: '0.875rem',
    borderRadius: '0.5rem',
    border: '1px solid var(--border)',
    backgroundColor: 'var(--background)',
    overflowX: 'auto',
    cursor: 'pointer',
  },
  '.cm-md-mermaid-fallback': {
    margin: '0',
    fontFamily: 'var(--font-mono)',
    fontSize: '0.8125rem',
    color: 'var(--muted-foreground)',
    whiteSpace: 'pre-wrap',
  },
  '.cm-md-table-line': {
    fontFamily: 'var(--font-mono)',
    fontSize: '0.875rem',
  },
  '.cm-md-table-header': { fontWeight: '600' },
  '.cm-md-table-delimiter': { color: 'var(--muted-foreground)' },
  '.cm-md-horizontal-rule': { color: 'var(--muted-foreground)' },
})
