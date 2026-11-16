// src/features/map/hooks/useMapKeyboard.ts — keyboard access to the map (plan 30 §11). Keys act when focus is inside
// the stage; Esc works anywhere in the map and walks back one step at a time. Typing in a field, or holding ⌘ / Ctrl
// / Alt, leaves every key alone (⌘Z belongs to the history shortcuts).
import { useCallback } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent } from 'react'
import { isBubbleKey } from '@/lib/graph/clusters'
import { nearestInDirection, readingOrder, type Direction } from '@/lib/graph/geometry'
import { NUDGE_UNITS, ZOOM_STEP } from '@/lib/graph/viewport'
import type { Id } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import type { MapEngine } from '@/features/map/engine'
import type { PointerGestures } from '@/features/map/hooks/usePointerGestures'
import { useMapUi } from '@/features/map/mapUiStore'
import { MAP_TEXT } from '@/features/map/strings'

const ARROWS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
}

export interface KeyboardContext {
  engine: MapEngine
  gestures: PointerGestures
  selected(): Id | null
  select(id: Id | null): void
  addConcept(): void
  focusKey(key: string): void
  focusPill(edgeKey: string): void
}

export const isTyping = (t: EventTarget | null): boolean => {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName))
}

/** Esc, one step at a time. Returns true when something was closed or cleared. */
export function escapeStep(ctx: KeyboardContext): boolean {
  if (ctx.gestures.cancel()) return true
  const ui = useMapUi.getState()
  const s = useAppStore.getState()
  if (ui.editor) {
    ui.closeEditor()
    return true
  }
  if (ui.edgeEditor || ui.connectDraft) {
    ui.closePopovers()
    return true
  }
  if (ui.connecting) {
    ui.cancelConnecting()
    return true
  }
  if (s.linking) {
    if (s.pendingLink) return false // the relationship popover owns this Esc
    s.cancelLinking()
    return true
  }
  if (ctx.selected()) {
    ctx.select(null)
    useMapUi.getState().announce(MAP_TEXT.cleared)
    return true
  }
  return false
}

export function useMapKeyboard(ctx: { current: KeyboardContext }) {
  return useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (e.defaultPrevented || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return
      const c = ctx.current
      if (e.key === 'Escape') {
        if (escapeStep(c)) e.preventDefault()
        return
      }
      const stage = c.engine.stageRef.current
      const target = e.target as Element
      if (!stage || !stage.contains(target)) return
      const scene = c.engine.scene.current
      const vp = c.engine.vp
      const s = useAppStore.getState()
      const nodeKey = target.closest('[data-map-key]')?.getAttribute('data-map-key') ?? null
      const pillEl = target.closest('.map-pill')
      const edgeKey = pillEl?.closest('[data-edge-key]')?.getAttribute('data-edge-key') ?? null
      const handled = () => {
        e.preventDefault()
        e.stopPropagation()
      }

      const dir = ARROWS[e.key]
      if (dir) {
        if (nodeKey && e.shiftKey && !isBubbleKey(nodeKey)) {
          const box = scene.scene.boxes.get(nodeKey)
          if (!box) return
          const dx = dir === 'left' ? -NUDGE_UNITS : dir === 'right' ? NUDGE_UNITS : 0
          const dy = dir === 'up' ? -NUDGE_UNITS : dir === 'down' ? NUDGE_UNITS : 0
          s.moveConcept(nodeKey, box.x + dx, box.y + dy)
          const name = scene.concepts.find((x) => x.id === nodeKey)?.name ?? ''
          useMapUi.getState().announce(MAP_TEXT.moved(name))
          handled()
          return
        }
        if (nodeKey) {
          const next = nearestInDirection([...scene.scene.boxes.values()], nodeKey, dir)
          if (next) c.focusKey(next)
          handled()
          return
        }
        if (edgeKey) {
          const pills = [...scene.geo.entries()].map(([id, g]) => ({
            id,
            x: g.pill.x,
            y: g.pill.y,
            w: g.pillW,
            h: 24,
            r: 8,
          }))
          const order = readingOrder(pills)
          const i = order.indexOf(edgeKey)
          const step = dir === 'left' || dir === 'up' ? -1 : 1
          const next = order[(i + step + order.length) % order.length]
          if (next) c.focusPill(next)
          handled()
          return
        }
        return
      }

      switch (e.key) {
        case 'Enter':
        case ' ': {
          if (nodeKey) {
            c.engine.actions.current.activate(nodeKey)
            handled()
          } else if (edgeKey && pillEl) {
            const r = pillEl.getBoundingClientRect()
            const g = scene.geo.get(edgeKey)
            const anchor =
              r.width > 0
                ? { x: r.left + r.width / 2, y: r.top + r.height / 2 }
                : vp.toClient(g?.pill ?? { x: 0, y: 0 })
            c.engine.actions.current.openEdge(edgeKey, anchor)
            handled()
          }
          return
        }
        case 'F2':
          if (nodeKey && !isBubbleKey(nodeKey)) {
            c.engine.actions.current.rename(nodeKey)
            handled()
          }
          return
        case 'n':
        case 'N':
          c.addConcept()
          handled()
          return
        case 'c':
        case 'C':
          c.engine.actions.current.startConnectFrom(
            nodeKey && !isBubbleKey(nodeKey) ? nodeKey : (c.selected() ?? ''),
          )
          handled()
          return
        case 'Delete':
        case 'Backspace':
          if (nodeKey && !isBubbleKey(nodeKey)) {
            s.deleteConcept(nodeKey)
            handled()
          } else if (edgeKey && !edgeKey.startsWith('agg:')) {
            s.deleteEdge(edgeKey)
            handled()
          }
          return
        case '+':
        case '=':
          vp.zoomBy(ZOOM_STEP)
          handled()
          return
        case '-':
        case '_':
          vp.zoomBy(1 / ZOOM_STEP)
          handled()
          return
        case '0':
          vp.fit({ animate: true })
          handled()
          return
        case '1':
          vp.zoomTo100()
          handled()
          return
      }
    },
    [ctx],
  )
}
