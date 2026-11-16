// src/features/map/hooks/usePointerGestures.ts — click vs drag (R5), pan, node / bubble drag and drag-to-connect.
// Zero React renders per frame: positions are written into the registry's elements inside one rAF; the store hears
// once, at pointerup (moveConcept / moveConcepts / proposeEdge). D10: capture starts only after 4 px of travel, the
// double-click is two pointerups on the same key within 300 ms, and drag targets are found by geometry.
import { useEffect, useMemo, useRef } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { isBubbleKey, type SceneEdge } from '@/lib/graph/clusters'
import type { NodeBox, Point } from '@/lib/graph/geometry'
import { isDrag, panBy } from '@/lib/graph/viewport'
import type { Viewport } from '@/lib/model/types'
import {
  boxAt,
  edgeIndex,
  restoreGeometry,
  setRubber,
  setSvgFlag,
  updateIncident,
  type MapEngine,
} from '@/features/map/engine'
import { writeNode } from '@/features/map/registry'

export const DOUBLE_CLICK_MS = 300
export const EDGE_PAN_ZONE = 40
export const EDGE_PAN_SPEED = 14

type PressKind = 'node' | 'bubble' | 'connector' | 'edge' | 'background'

interface Press {
  pointerId: number
  kind: PressKind
  pan: boolean // middle button, background or edge: the press pans once it moves
  middle: boolean // the middle button only ever pans: no click, no double-click
  key: string | null // box key (node / bubble / connector origin)
  edgeKey: string | null
  sx: number
  sy: number
  x: number
  y: number
  v0: Viewport
  grab: Point // map offset from the box centre to the pointer at press time
  box: NodeBox | null
  moved: boolean
  target: string | null // connect drag: the concept under the pointer
  edges: Map<string, SceneEdge> | null
}

const raf = (cb: FrameRequestCallback) =>
  typeof window.requestAnimationFrame === 'function'
    ? window.requestAnimationFrame(cb)
    : (setTimeout(() => cb(performance.now()), 16) as unknown as number)
const caf = (id: number) =>
  typeof window.cancelAnimationFrame === 'function' ? window.cancelAnimationFrame(id) : clearTimeout(id)

export interface PointerHandlers {
  onPointerDown(e: ReactPointerEvent<HTMLDivElement>): void
  onPointerMove(e: ReactPointerEvent<HTMLDivElement>): void
  onPointerUp(e: ReactPointerEvent<HTMLDivElement>): void
  onPointerCancel(e: ReactPointerEvent<HTMLDivElement>): void
  onLostPointerCapture(e: ReactPointerEvent<HTMLDivElement>): void
  onPointerOver(e: ReactPointerEvent<HTMLDivElement>): void
  onPointerLeave(): void
}

export interface PointerGestures extends PointerHandlers {
  /** Esc during a drag: put everything back and commit nothing. Returns true when a drag was cancelled. */
  cancel(): boolean
  active(): boolean
}

export function usePointerGestures(engine: MapEngine): PointerGestures {
  const press = useRef<Press | null>(null)
  const frame = useRef(0)
  const autoPan = useRef(0)
  const lastUp = useRef<{ key: string; t: number } | null>(null)
  const hover = useRef<string | null>(null)
  /** Removes the window listener that ends a press released outside the stage (before capture was taken). */
  const unwatch = useRef<(() => void) | null>(null)

  useEffect(
    () => () => {
      if (frame.current) caf(frame.current)
      if (autoPan.current) caf(autoPan.current)
      unwatch.current?.()
    },
    [],
  )

  return useMemo(() => {
    const { vp, registry } = engine

    const setHover = (key: string | null) => {
      if (hover.current === key) return
      const scene = engine.scene.current
      for (const k of [hover.current, key]) {
        if (!k) continue
        for (const ek of scene.incident.get(k) ?? []) {
          const g = registry.edges.get(ek)?.g
          if (!g) continue
          if (k === key) g.dataset.hover = 'true'
          else delete g.dataset.hover
        }
      }
      hover.current = key
    }

    const setConnectTarget = (p: Press, key: string | null) => {
      if (p.target === key) return
      if (p.target) registry.nodes.get(p.target)?.removeAttribute('data-connect-target')
      if (key) registry.nodes.get(key)?.setAttribute('data-connect-target', 'true')
      p.target = key
    }

    const clearRubber = () => setRubber(engine, null)

    /** One frame of whatever the press is doing (newest pointer position only). */
    const step = () => {
      frame.current = 0
      const p = press.current
      if (!p || !p.moved) return
      if (p.pan) {
        vp.schedule(panBy(p.v0, p.x - p.sx, p.y - p.sy))
        vp.gestureTouched()
        return
      }
      const at = vp.toMap(p.x, p.y)
      if ((p.kind === 'node' || p.kind === 'bubble') && p.box && p.key) {
        const pos = { x: at.x - p.grab.x, y: at.y - p.grab.y }
        writeNode(registry.nodes.get(p.key), pos)
        updateIncident(engine, new Map([[p.key, { ...p.box, x: pos.x, y: pos.y }]]), p.edges!)
      } else if (p.kind === 'connector' && p.box && p.key) {
        const from = { x: p.box.x + p.box.w / 2, y: p.box.y }
        setRubber(engine, from, at)
        setConnectTarget(p, boxAt(engine.scene.current, at, { conceptsOnly: true, except: p.key, grow: 4 }))
      }
      vp.gestureTouched()
    }
    const requestStep = () => {
      if (!frame.current) frame.current = raf(step)
    }

    /** While a node or the rubber band is held near a stage edge, the map scrolls towards it. */
    const autoPanStep = () => {
      autoPan.current = 0
      const p = press.current
      if (!p || !p.moved || p.pan) return
      const s = vp.stage()
      const lx = p.x - s.left,
        ly = p.y - s.top
      const speed = (d: number) =>
        d < EDGE_PAN_ZONE ? (EDGE_PAN_SPEED * (EDGE_PAN_ZONE - Math.max(0, d))) / EDGE_PAN_ZONE : 0
      const vx = speed(lx) - speed(s.w - lx)
      const vy = speed(ly) - speed(s.h - ly)
      if (vx === 0 && vy === 0) return
      vp.schedule(panBy(vp.get(), vx, vy))
      requestStep()
      autoPan.current = raf(autoPanStep)
    }

    const release = (e: { currentTarget: HTMLDivElement; pointerId: number }) => {
      try {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId))
          e.currentTarget.releasePointerCapture(e.pointerId)
      } catch {
        /* already released */
      }
    }

    /** Ends a drag without committing: the revert rule. */
    const abort = (p: Press) => {
      if (frame.current) caf(frame.current)
      frame.current = 0
      if (p.kind === 'node' || p.kind === 'bubble') {
        if (p.key) restoreGeometry(engine, [p.key])
        if (p.key) registry.nodes.get(p.key)?.removeAttribute('data-dragging')
        setSvgFlag(engine, 'gesture', null)
      }
      if (p.kind === 'connector') {
        setConnectTarget(p, null)
        clearRubber()
      }
      vp.gestureEnded()
    }

    const startDrag = (p: Press, e: ReactPointerEvent<HTMLDivElement>) => {
      p.moved = true
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* the pointer is gone; pointerup will still end the press */
      }
      setHover(null)
      if (p.pan) {
        vp.gestureStarted('pan')
        return
      }
      if (p.kind === 'connector') {
        vp.gestureStarted('connect')
        return
      }
      vp.gestureStarted('drag')
      p.edges = edgeIndex(engine.scene.current)
      if (p.key) registry.nodes.get(p.key)?.setAttribute('data-dragging', 'true')
    }

    const stopWatching = () => {
      unwatch.current?.()
      unwatch.current = null
    }

    /** Drops a press without a click: the button was released where the stage could not hear it. */
    const forget = (p: Press) => {
      if (press.current !== p) return
      press.current = null
      stopWatching()
      if (autoPan.current) caf(autoPan.current)
      autoPan.current = 0
      if (p.moved) abort(p)
      const stage = engine.stageRef.current
      try {
        if (stage?.hasPointerCapture?.(p.pointerId)) stage.releasePointerCapture(p.pointerId)
      } catch {
        /* already released */
      }
    }

    /** Capture starts only after 4 px (D10), so a quick flick off the stage releases the button outside it. The
     *  window still hears that pointerup (bubbling, after the stage's own handler), and it ends the press. */
    const watchRelease = (p: Press) => {
      stopWatching()
      const onUp = (ev: PointerEvent) => {
        if (ev.pointerId === p.pointerId) forget(p)
      }
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
      unwatch.current = () => {
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
      }
    }

    const handlers: PointerGestures = {
      onPointerDown(e) {
        if (e.button !== 0 && e.button !== 1) return
        if (press.current) return
        const el = e.target as Element
        // HTML overlays inside the stage (the name editor) keep their own pointer behaviour.
        if (el.closest('[data-map-overlay]')) return
        vp.refreshStage()
        const connector = el.closest('[data-connector]')
        const nodeEl = el.closest('[data-map-key]')
        const edgeEl = el.closest('[data-edge-key]')
        const key = nodeEl?.getAttribute('data-map-key') ?? null
        let kind: PressKind = 'background'
        if (connector && key) kind = 'connector'
        else if (key) kind = isBubbleKey(key) ? 'bubble' : 'node'
        else if (edgeEl) kind = 'edge'
        const box = key ? (engine.scene.current.scene.boxes.get(key) ?? null) : null
        const at = vp.toMap(e.clientX, e.clientY)
        press.current = {
          pointerId: e.pointerId,
          kind,
          pan: e.button === 1 || kind === 'background' || kind === 'edge',
          middle: e.button === 1,
          key,
          edgeKey: edgeEl?.getAttribute('data-edge-key') ?? null,
          sx: e.clientX,
          sy: e.clientY,
          x: e.clientX,
          y: e.clientY,
          v0: vp.get(),
          grab: box ? { x: at.x - box.x, y: at.y - box.y } : { x: 0, y: 0 },
          box,
          moved: false,
          target: null,
          edges: null,
        }
        watchRelease(press.current)
        if (e.button === 1) e.preventDefault() // no autoscroll cursor
      },
      onPointerMove(e) {
        const p = press.current
        if (!p || e.pointerId !== p.pointerId) return
        // A pointer that moves with no button down was released somewhere we did not hear: never drag with it.
        if (e.buttons === 0) {
          forget(p)
          return
        }
        p.x = e.clientX
        p.y = e.clientY
        if (!p.moved) {
          if (!isDrag(p.x - p.sx, p.y - p.sy)) return
          startDrag(p, e)
        }
        requestStep()
        if (!p.pan && !autoPan.current) autoPan.current = raf(autoPanStep)
      },
      onPointerUp(e) {
        const p = press.current
        if (!p || e.pointerId !== p.pointerId) return
        press.current = null
        stopWatching()
        if (autoPan.current) caf(autoPan.current)
        autoPan.current = 0
        const actions = engine.actions.current
        if (p.moved) {
          if (frame.current) {
            caf(frame.current)
            frame.current = 0
          }
          release(e)
          if (p.pan) {
            vp.schedule(panBy(p.v0, e.clientX - p.sx, e.clientY - p.sy))
            vp.gestureEnded()
            return
          }
          if ((p.kind === 'node' || p.kind === 'bubble') && p.key && p.box) {
            const at = vp.toMap(e.clientX, e.clientY)
            const pos = { x: at.x - p.grab.x, y: at.y - p.grab.y }
            registry.nodes.get(p.key)?.removeAttribute('data-dragging')
            restoreGeometry(engine, [p.key]) // the revert rule; React writes the committed values next
            vp.gestureEnded()
            if (p.kind === 'node') actions.commitMove(p.key, pos)
            else actions.commitBubbleMove(p.key, { x: pos.x - p.box.x, y: pos.y - p.box.y })
            return
          }
          if (p.kind === 'connector' && p.key) {
            const at = vp.toMap(e.clientX, e.clientY)
            const target = boxAt(engine.scene.current, at, { conceptsOnly: true, except: p.key, grow: 4 })
            setConnectTarget(p, null)
            clearRubber()
            vp.gestureEnded()
            if (target) actions.proposeEdge(p.key, target, { x: e.clientX, y: e.clientY })
            return
          }
          vp.gestureEnded()
          return
        }
        if (p.middle) return
        // A click. Two pointerups on the same key within 300 ms are a double-click (D10).
        const clickKey = p.key ?? (p.kind === 'edge' ? `edge:${p.edgeKey}` : 'background')
        const now = e.timeStamp || performance.now()
        const prev = lastUp.current
        const double = !!prev && prev.key === clickKey && now - prev.t <= DOUBLE_CLICK_MS
        lastUp.current = double ? null : { key: clickKey, t: now }
        if (double) {
          if (p.kind === 'node' && p.key) actions.rename(p.key)
          else if (p.kind === 'background') actions.createAt(vp.toMap(e.clientX, e.clientY))
          return
        }
        if (p.kind === 'connector' && p.key) actions.startConnectFrom(p.key)
        else if ((p.kind === 'node' || p.kind === 'bubble') && p.key) actions.activate(p.key)
        else if (p.kind === 'edge' && p.edgeKey) {
          const pill = registry.pills.get(p.edgeKey)
          const r = pill?.getBoundingClientRect()
          const anchor =
            r && r.width > 0
              ? { x: r.left + r.width / 2, y: r.top + r.height / 2 }
              : { x: e.clientX, y: e.clientY }
          actions.openEdge(p.edgeKey, anchor)
        } else if (p.kind === 'background') actions.clearAll()
      },
      onPointerCancel(e) {
        const p = press.current
        if (!p || e.pointerId !== p.pointerId) return
        press.current = null
        stopWatching()
        if (p.moved) abort(p)
        release(e)
      },
      onLostPointerCapture(e) {
        const p = press.current
        if (!p || e.pointerId !== p.pointerId || !p.moved) return
        press.current = null
        stopWatching()
        abort(p)
      },
      onPointerOver(e) {
        if (press.current?.moved || vp.gesture()) return
        const key = (e.target as Element).closest?.('[data-map-key]')?.getAttribute('data-map-key') ?? null
        setHover(key)
      },
      onPointerLeave() {
        if (!press.current?.moved) setHover(null)
      },
      cancel() {
        const p = press.current
        if (!p || !p.moved) return false
        press.current = null
        stopWatching()
        abort(p)
        const stage = engine.stageRef.current
        try {
          if (stage?.hasPointerCapture?.(p.pointerId)) stage.releasePointerCapture(p.pointerId)
        } catch {
          /* already released */
        }
        return true
      },
      active: () => !!press.current?.moved,
    }
    return handlers
  }, [engine])
}
