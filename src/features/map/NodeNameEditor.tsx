// src/features/map/NodeNameEditor.tsx — naming a concept in place: an HTML field drawn as a node over the map point
// (create) or over the node (rename). It follows pans and zooms through the viewport subscription, without renders.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { MAX_NAME_LENGTH, type Id } from '@/lib/model/types'
import { mapToScreen } from '@/lib/graph/viewport'
import { NODE_H } from '@/lib/graph/geometry'
import { useAppStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import type { ViewportController } from '@/features/map/hooks/useViewport'
import type { NameEditor } from '@/features/map/mapUiStore'
import { MAP_TEXT } from '@/features/map/strings'

export interface NodeNameEditorProps {
  mapId: Id
  editor: NameEditor
  vp: ViewportController
  /** Current centre and width of the node being renamed. */
  at: { x: number; y: number; w: number }
  initialName: string
  connectName: string | null
  onClose(): void
  onCreated(id: Id): void
}

export function NodeNameEditor(p: NodeNameEditorProps) {
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const done = useRef(false)
  const [name, setName] = useState(p.initialName)
  const [connect, setConnect] = useState(true)
  const checkboxId = useId()
  const { vp, at } = p

  useLayoutEffect(() => {
    const place = () => {
      const el = box.current
      if (!el) return
      const v = vp.get()
      const s = mapToScreen(v, at)
      const w = Math.max(180, Math.min(320, at.w * v.k))
      el.style.width = `${w}px`
      el.style.left = `${Math.round(s.x - w / 2)}px`
      el.style.top = `${Math.round(s.y - Math.max(NODE_H * v.k, 44) / 2)}px`
    }
    place()
    return vp.subscribe(place)
  }, [vp, at])

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
  }, [])

  const commit = () => {
    if (done.current) return
    done.current = true
    const trimmed = name.trim()
    const s = useAppStore.getState()
    if (trimmed) {
      if (p.editor.kind === 'rename') {
        if (trimmed !== p.initialName) s.updateConcept(p.editor.id, { name: trimmed })
      } else {
        const id = s.createConcept({
          mapId: p.mapId,
          name: trimmed,
          x: Math.round(p.editor.x),
          y: Math.round(p.editor.y),
          unitId: p.editor.unitId,
        })
        if (id && p.editor.connectFrom && connect)
          s.createEdge({ from: p.editor.connectFrom, to: id, label: 'related to' })
        if (id) p.onCreated(id)
      }
    }
    p.onClose()
  }
  const cancel = () => {
    done.current = true
    p.onClose()
  }

  const creating = p.editor.kind === 'create'
  return (
    <div
      ref={box}
      data-map-overlay=""
      className="absolute z-(--z-map-overlay) flex flex-col gap-1.5"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) commit()
      }}
      onKeyDown={(e) => {
        e.stopPropagation() // typing never reaches the map shortcuts
        if (e.key === 'Escape') {
          e.preventDefault()
          cancel()
        } else if (e.key === 'Enter' && e.target === input.current) {
          e.preventDefault()
          commit()
        }
      }}
    >
      <input
        ref={input}
        value={name}
        maxLength={MAX_NAME_LENGTH}
        placeholder={MAP_TEXT.namePlaceholder}
        aria-label={creating ? MAP_TEXT.nameLabel : MAP_TEXT.renameLabel(p.initialName)}
        onChange={(e) => setName(e.target.value)}
        className={cn(
          'h-14 w-full rounded-2xl border-[1.5px] bg-surface px-4 text-center text-[15px] font-bold text-ink shadow-md outline-none placeholder:font-normal placeholder:text-ink-muted',
          creating ? 'border-dashed border-blue-500' : 'border-blue-500',
          'focus-visible:ring-4 focus-visible:ring-blue-200',
        )}
      />
      {creating && p.connectName && (
        <label
          htmlFor={checkboxId}
          className="flex cursor-pointer items-center gap-2 self-center rounded-md bg-surface/95 px-2 py-1 text-xs text-ink shadow-xs"
        >
          <input
            id={checkboxId}
            type="checkbox"
            checked={connect}
            onChange={(e) => setConnect(e.target.checked)}
            className="size-3.5 accent-blue-600"
          />
          {MAP_TEXT.connectNew(p.connectName)}
        </label>
      )}
    </div>
  )
}
