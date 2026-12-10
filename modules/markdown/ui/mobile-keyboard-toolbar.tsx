'use client'

import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'
import {
  BoldIcon,
  CheckIcon,
  ChevronDownIcon,
  CodeIcon,
  Heading2Icon,
  Heading3Icon,
  ItalicIcon,
  Link2Icon,
  Link2OffIcon,
  ListIcon,
  MinusIcon,
  PlusIcon,
  SigmaIcon,
  SparklesIcon,
  StrikethroughIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useI18n } from '@/lib/i18n'
import {
  getCurrentLiveWritingContext,
  requestAgentInlineAsk,
} from '@/lib/writing-context-bridge'
import { deleteTopLevelBlock, findActiveTopLevelBlockIndex } from './block-operations'
import {
  addColumnAfterSmart,
  addRowAfterSmart,
  deleteColumnSmart,
  deleteRowSmart,
} from './table-commands'

type MobileKeyboardToolbarProps = {
  editor: Editor
  focused: boolean
  onOpenInsertMenu: (anchorEl: HTMLElement) => void
  onWrapInlineMath: () => void
}

/**
 * 移动端（`< md` / 触屏）键盘伴随单行格式与块操作栏：
 * - 基于 `window.visualViewport` 自动贴合软键盘顶部；无软键盘时直接贴底并适配安全区（此时 `FloatingDock` 已自动退避隐藏）；
 * - 替代与 iOS/Android 系统「拷贝/粘贴」菜单冲突的顶部选区浮层，并在左侧动态置顶表格/删块/问 AI 等上下文操作。
 */
export function MobileKeyboardToolbar({
  editor,
  focused,
  onOpenInsertMenu,
  onWrapInlineMath,
}: MobileKeyboardToolbarProps) {
  const { t } = useI18n()
  const [keyboardOffset, setKeyboardOffset] = useState(0)
  const [linkOpen, setLinkOpen] = useState(false)
  const [linkHref, setLinkHref] = useState('')
  const [, setTick] = useState(0)

  useEffect(() => {
    if (!focused) return
    const bump = () => setTick(n => n + 1)
    editor.on('selectionUpdate', bump)
    editor.on('update', bump)
    return () => {
      editor.off('selectionUpdate', bump)
      editor.off('update', bump)
    }
  }, [editor, focused])

  useEffect(() => {
    if (typeof window === 'undefined' || !window.visualViewport) return
    const vv = window.visualViewport
    const syncViewport = () => {
      const occluded = Math.max(0, Math.round(window.innerHeight - (vv.offsetTop + vv.height)))
      setKeyboardOffset(occluded > 40 ? occluded : 0)
    }
    syncViewport()
    vv.addEventListener('resize', syncViewport)
    vv.addEventListener('scroll', syncViewport)
    return () => {
      vv.removeEventListener('resize', syncViewport)
      vv.removeEventListener('scroll', syncViewport)
    }
  }, [])

  if (!focused || !editor.isEditable) return null

  const { selection } = editor.state
  const inTable = editor.isActive('table')
  const hasSelection = !selection.empty && !('$anchorCell' in selection)
  const selectedAtomicName = (selection as { node?: { type?: { name?: string } } }).node?.type?.name
  const inComplexBlock =
    selectedAtomicName === 'image' ||
    selectedAtomicName === 'horizontalRule' ||
    editor.isActive('codeBlock') ||
    editor.isActive('githubAlert')

  function applyLink() {
    const trimmed = linkHref.trim()
    if (!trimmed) {
      editor.chain().focus().unsetLink().run()
    } else if (/^(?:https?:\/\/|mailto:|\/)/i.test(trimmed)) {
      editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run()
    }
    setLinkOpen(false)
  }

  function handleDeleteCurrentBlock() {
    if (selectedAtomicName) {
      editor.chain().focus().deleteSelection().run()
      return
    }
    const index = findActiveTopLevelBlockIndex(editor.state.doc, selection.from)
    if (index !== null) {
      deleteTopLevelBlock(editor, index)
    }
  }

  const bottomStyle =
    keyboardOffset > 0
      ? { bottom: `${keyboardOffset}px` }
      : { bottom: '0px', paddingBottom: 'calc(0.375rem + env(safe-area-inset-bottom))' }

  return (
    <div
      role="toolbar"
      aria-label={t.editor.mobileFormatToolbar}
      style={bottomStyle}
      className="fixed inset-x-0 z-50 flex items-center gap-1 border-t border-border bg-popover/95 px-2 py-1.5 text-popover-foreground shadow-sm backdrop-blur-md md:hidden"
    >
      {linkOpen ? (
        <div className="flex flex-1 items-center gap-1.5">
          <Input
            value={linkHref}
            onChange={event => setLinkHref(event.target.value)}
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                applyLink()
              } else if (event.key === 'Escape') {
                event.preventDefault()
                setLinkOpen(false)
              }
            }}
            placeholder={t.editor.linkPlaceholder}
            className="h-8 flex-1 text-sm"
          />
          <Button type="button" size="sm" onClick={applyLink}>
            <CheckIcon />
            {t.editor.applyBtn}
          </Button>
          {editor.isActive('link') && (
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t.editor.removeLink}
              onClick={() => {
                editor.chain().focus().unsetLink().run()
                setLinkOpen(false)
              }}
            >
              <Link2OffIcon />
            </Button>
          )}
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t.editor.cancelBtn}
            onClick={() => setLinkOpen(false)}
          >
            <XIcon />
          </Button>
        </div>
      ) : (
        <>
          <div className="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {inTable && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={t.editor.addRow}
                  className="h-8 shrink-0 px-2 text-xs"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => addRowAfterSmart(editor)}
                >
                  <PlusIcon />
                  {t.editor.rowShort}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={t.editor.deleteRow}
                  className="h-8 shrink-0 px-2 text-xs"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => deleteRowSmart(editor)}
                >
                  <MinusIcon />
                  {t.editor.rowShort}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={t.editor.addColumn}
                  className="h-8 shrink-0 px-2 text-xs"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => addColumnAfterSmart(editor)}
                >
                  <PlusIcon />
                  {t.editor.colShort}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={t.editor.deleteColumn}
                  className="h-8 shrink-0 px-2 text-xs"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => deleteColumnSmart(editor)}
                >
                  <MinusIcon />
                  {t.editor.colShort}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={t.editor.deleteTable}
                  className="h-8 shrink-0 px-2 text-xs text-destructive hover:text-destructive"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => editor.chain().focus().deleteTable().run()}
                >
                  <Trash2Icon />
                  {t.editor.deleteTable}
                </Button>
                <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" />
              </>
            )}

            {inComplexBlock && !inTable && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 shrink-0 gap-1 px-2 text-xs text-destructive hover:text-destructive"
                  onMouseDown={e => e.preventDefault()}
                  onClick={handleDeleteCurrentBlock}
                >
                  <Trash2Icon className="size-3.5" />
                  {t.editor.deleteBlock}
                </Button>
                <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" />
              </>
            )}

            {hasSelection && (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-8 shrink-0 gap-1 px-2 text-xs font-medium text-foreground"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => {
                    const selectedText = editor.state.doc
                      .textBetween(selection.from, selection.to, '\n')
                      .trim()
                    if (!selectedText) return
                    requestAgentInlineAsk({
                      postId: getCurrentLiveWritingContext()?.id ?? null,
                      selectedText,
                    })
                  }}
                >
                  <SparklesIcon className="size-3.5" aria-hidden="true" />
                  <span>{t.editor.askAi}</span>
                </Button>
                <span aria-hidden="true" className="mx-1 h-4 w-px shrink-0 bg-border" />
              </>
            )}

            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t.editor.insertBlock}
              className="shrink-0"
              onMouseDown={e => e.preventDefault()}
              onClick={event => onOpenInsertMenu(event.currentTarget)}
            >
              <PlusIcon />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-pressed={editor.isActive('bold')}
              aria-label={t.editor.bold}
              className="shrink-0"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <BoldIcon />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-pressed={editor.isActive('italic')}
              aria-label={t.editor.italic}
              className="shrink-0"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <ItalicIcon />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-pressed={editor.isActive('strike')}
              aria-label={t.editor.strikethrough}
              className="shrink-0"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              <StrikethroughIcon />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-pressed={editor.isActive('code')}
              aria-label={t.editor.inlineCode}
              className="shrink-0"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleCode().run()}
            >
              <CodeIcon />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-pressed={editor.isActive('link')}
              aria-label={t.editor.link}
              className="shrink-0"
              onMouseDown={e => e.preventDefault()}
              onClick={() => {
                setLinkHref(String(editor.getAttributes('link').href ?? ''))
                setLinkOpen(true)
              }}
            >
              <Link2Icon />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-pressed={editor.isActive('heading', { level: 2 })}
              aria-label={t.editor.heading2}
              className="shrink-0"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            >
              <Heading2Icon />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-pressed={editor.isActive('heading', { level: 3 })}
              aria-label={t.editor.heading3}
              className="shrink-0"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            >
              <Heading3Icon />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-pressed={editor.isActive('bulletList')}
              aria-label={t.editor.bulletList}
              className="shrink-0"
              onMouseDown={e => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
              <ListIcon />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t.editor.mathBlock}
              className="shrink-0"
              onMouseDown={e => e.preventDefault()}
              onClick={onWrapInlineMath}
            >
              <SigmaIcon />
            </Button>
            <Button
              type="button"
              size="icon-sm"
              variant="ghost"
              aria-label={t.editor.deleteBlock}
              className="shrink-0 text-destructive hover:text-destructive"
              onMouseDown={e => e.preventDefault()}
              onClick={handleDeleteCurrentBlock}
            >
              <Trash2Icon />
            </Button>
          </div>

          <span aria-hidden="true" className="h-4 w-px shrink-0 bg-border" />
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            aria-label={t.editor.dismissKeyboard}
            className="shrink-0"
            onMouseDown={e => e.preventDefault()}
            onClick={() => editor.commands.blur()}
          >
            <ChevronDownIcon />
          </Button>
        </>
      )}
    </div>
  )
}
