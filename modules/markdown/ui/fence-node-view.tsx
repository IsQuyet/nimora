'use client'

import { useContext, useId, useState, type MouseEvent } from 'react'
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react'
import { PencilIcon, Trash2Icon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogClose, DialogContent, DialogFooter, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useI18n } from '@/lib/i18n'
import { fenceNode, fenceTitle, Mermaid } from '../code-fence'
import { CodeBlockFrame } from './code-block'
import { EditorMode, MermaidSvgCache } from './editor-context'
import { MermaidBlock } from './mermaid-block'

function FenceControls({ node, editor, getPos, deleteNode, updateAttributes, editing, onEditing }: NodeViewProps & {
  editing: boolean
  onEditing: (editing: boolean) => void
}) {
  const { t } = useI18n()
  const languageList = useId()
  const diagram = node.type.name === Mermaid.name
  const label = diagram ? t.editor.editMermaid : t.editor.editCodeBlock

  function apply(form: HTMLFormElement) {
    const pos = getPos()
    if (!editor.isEditable || typeof pos !== 'number' || editor.state.doc.nodeAt(pos) !== node) return
    const data = new FormData(form)
    const language = String(data.get('language') ?? '').trim() || null
    const meta = String(data.get('meta') ?? '').trim()
    const source = diagram ? String(data.get('source') ?? '') : node.textContent
    const next = fenceNode(language, meta, source)
    if (next.type === node.type.name) {
      updateAttributes(next.attrs ?? {})
    } else {
      const replacement = editor.schema.nodeFromJSON(next)
      editor.view.dispatch(editor.state.tr.replaceWith(pos, pos + node.nodeSize, replacement))
    }
    onEditing(false)
  }

  return (
    <div contentEditable={false} className="pointer-events-none absolute left-1/2 top-0 z-10 flex -translate-x-1/2 -translate-y-1/2 gap-1 group-hover/fence:pointer-events-auto focus-within:pointer-events-auto [@media(hover:none)]:pointer-events-auto rounded-md bg-popover text-popover-foreground opacity-0 shadow-sm transition-opacity group-hover/fence:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
      <Button type="button" variant="quiet" size="icon-sm" aria-label={label} onClick={() => onEditing(true)}>
        <PencilIcon />
      </Button>
      <Button type="button" variant="quiet" size="icon-sm" aria-label={t.editor.deleteCodeBlock} onClick={() => deleteNode()}>
        <Trash2Icon />
      </Button>
      <Dialog open={editing} onOpenChange={onEditing}>
        <DialogContent aria-describedby={undefined} onKeyDown={event => {
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
            event.preventDefault()
            event.stopPropagation()
          }
        }}>
          <DialogTitle>{label}</DialogTitle>
          <form className="grid gap-3" onSubmit={event => {
            event.preventDefault()
            event.stopPropagation()
            apply(event.currentTarget)
          }}>
            {diagram && (
              <label className="grid gap-1 text-sm">
                {t.editor.modeSource}
                <Textarea className="min-h-48 font-mono" name="source" defaultValue={node.attrs.source} />
              </label>
            )}
            <div className="flex gap-2">
              <label className="grid w-1/3 gap-1 text-sm">
                {t.editor.codeLanguage}
                <Input name="language" list={languageList} pattern="\S*" defaultValue={diagram ? 'mermaid' : node.attrs.language ?? ''} />
                <datalist id={languageList}>
                  {['typescript', 'javascript', 'tsx', 'jsx', 'python', 'bash', 'json', 'yaml', 'sql', 'rust', 'go', 'css', 'html', 'markdown', 'mermaid', 'diff'].map(lang => <option key={lang} value={lang} />)}
                </datalist>
              </label>
              <label className="grid flex-1 gap-1 text-sm">
                {t.editor.codeMeta}
                <Input name="meta" defaultValue={node.attrs.meta} placeholder={'title="…"'} />
              </label>
            </div>
            <DialogFooter>
              <DialogClose asChild><Button type="button" variant="outline">{t.common.cancel}</Button></DialogClose>
              <Button type="submit">{t.editor.applyBtn}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}

export function FenceNodeView(props: NodeViewProps) {
  const { node } = props
  const editable = useContext(EditorMode)
  const mermaidSvgs = useContext(MermaidSvgCache)
  const [editing, setEditing] = useState(false)
  if (!editable && editing) setEditing(false)
  const diagram = node.type.name === Mermaid.name
  const title = fenceTitle(node.attrs.meta)
  const language = node.attrs.language || undefined

  return (
    <NodeViewWrapper className="group/fence relative" onDoubleClick={(event: MouseEvent) => {
      if (editable && diagram && !(event.target instanceof Element && event.target.closest('button'))) setEditing(true)
    }}>
      {diagram ? (
        <MermaidBlock source={node.attrs.source} title={title} mermaidSvgs={mermaidSvgs} />
      ) : (
        <CodeBlockFrame language={language} title={title} copyText={node.textContent}>
          <pre data-language={language} className="overflow-x-auto px-4 py-3 font-mono text-sm leading-6">
            <NodeViewContent<'code'> as="code" className="font-mono text-sm leading-6 whitespace-pre" />
          </pre>
        </CodeBlockFrame>
      )}
      {editable && <FenceControls {...props} editing={editing} onEditing={setEditing} />}
    </NodeViewWrapper>
  )
}

export const EditableMermaid = Mermaid.extend({
  addNodeView() {
    return ReactNodeViewRenderer(FenceNodeView)
  },
})
