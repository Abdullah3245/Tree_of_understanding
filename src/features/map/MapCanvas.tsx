// src/features/map/MapCanvas.tsx — the concept map (R5, R6, map side of R7, clusters of R8). One <svg>, one world group
// whose transform the viewport controller writes imperatively; React renders the scene and re-renders only what a
// selection, a link or a commit changed. Mounted with key={mapId}.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { MousePointer2 } from 'lucide-react'
import { ShareMapDialog } from '@/features/privacy'
import { LINKING, TOAST } from '@/lib/copy'
import { branchUnits, centroid, isBubbleKey, unitIdOfKey } from '@/lib/graph/clusters'
import { focusSet, type FocusResult } from '@/lib/graph/focus'
import { BUBBLE_PAD_X, NODE_H, truncateToWidth, type NodeBox, type Point } from '@/lib/graph/geometry'
import { findFreeSpot, layoutMap } from '@/lib/graph/layout'
import { LEGIBLE_K, boundsAround, bubbleScaleFor, easeOutCubic } from '@/lib/graph/viewport'
import { newId } from '@/lib/model/ids'
import { edgeSentence } from '@/lib/model/relations'
import type { Id } from '@/lib/model/types'
import { prefersReducedMotion } from '@/lib/motion'
import { record } from '@/lib/perf/metrics'
import { useAppStore } from '@/lib/store'
import { useMapUnits } from '@/lib/store/hooks'
import { STORE_TOAST } from '@/lib/store/messages'
import { selectView } from '@/lib/store/view'
import { cn } from '@/lib/utils'
import { ClusterBubble } from '@/features/map/ClusterBubble'
import { MapControls } from '@/features/map/controls/MapControls'
import { EmptyMap } from '@/features/map/EmptyMap'
import { restoreGeometry, writeAll, type MapActions, type MapEngine } from '@/features/map/engine'
import { useEnterAnimations } from '@/features/map/hooks/useEnterAnimations'
import { useLinkPulse } from '@/features/map/hooks/useLinkPulse'
import { useMapDrop } from '@/features/map/hooks/useMapDrop'
import { useMapKeyboard, type KeyboardContext } from '@/features/map/hooks/useMapKeyboard'
import { useMapScene, type MapScene } from '@/features/map/hooks/useMapScene'
import { takeFocusStart, useMapSelection } from '@/features/map/hooks/useMapSelection'
import { usePointerGestures } from '@/features/map/hooks/usePointerGestures'
import { useViewport } from '@/features/map/hooks/useViewport'
import { useWheel } from '@/features/map/hooks/useWheel'
import { MapEdge, type EdgeFocus } from '@/features/map/MapEdge'
import { MapHeader } from '@/features/map/MapHeader'
import { MapLiveRegion } from '@/features/map/MapLiveRegion'
import { badgeDelays, expandDelays, rippleDelays } from '@/features/map/motionPlan'
import { MapNode, type NodeFocus, type NodeMode } from '@/features/map/MapNode'
import { setActiveMap, useMapUi, type ActiveMapHandle } from '@/features/map/mapUiStore'
import { measure } from '@/features/map/measure'
import { ModeBanner, ModeBannerActions, type BannerContent } from '@/features/map/ModeBanner'
import { NodeNameEditor } from '@/features/map/NodeNameEditor'
import { ConnectPopover } from '@/features/map/popovers/ConnectPopover'
import { EdgeEditor } from '@/features/map/popovers/EdgeEditor'
import { createRegistry } from '@/features/map/registry'
import { MAP_TEXT } from '@/features/map/strings'
import './map.css'

export interface MapCanvasProps {
  mapId: Id
}

const TIDY_MS = 360
const raf = (cb: FrameRequestCallback) =>
  typeof window.requestAnimationFrame === 'function'
    ? window.requestAnimationFrame(cb)
    : (setTimeout(() => cb(performance.now()), 16) as unknown as number)

/** Concept ids that every file being linked is already connected to ('' when not linking). */
const selectLinkedKey = (s: ReturnType<typeof useAppStore.getState>): string => {
  if (!s.linking || s.linking.paths.length === 0) return ''
  const view = selectView(s)
  let common: Id[] | null = null
  for (const path of s.linking.paths) {
    const ids = new Set<Id>(view.fileByPath.get(path)?.conceptIds ?? [])
    common = common === null ? [...ids] : common.filter((id) => ids.has(id))
  }
  return (common ?? []).sort().join(',')
}

/** Where the mode banner sits over a canvas `w` px wide (ModeBanner's FRAME: 64 px tall, at most 560 px wide, centred,
 *  16 px from the top from 1160 px up, else 64 px down, under the toolbar). */
function bannerGeometry(w: number) {
  const width = Math.min(560, w - 48)
  const top = w >= 1160 ? 16 : 64
  return { left: (w - width) / 2, right: (w + width) / 2, bottom: top + 64 }
}

/** Focus that arrived from the keyboard (or code), not from a click that is about to start a drag. */
function isKeyboardFocus(el: Element): boolean {
  try {
    return el.matches(':focus-visible')
  } catch {
    return true
  }
}

/** Every visible box with cluster bubbles at their map size (scale 1), whatever size they are drawn at right now. */
function baseBoxes(ms: MapScene): NodeBox[] {
  const out: NodeBox[] = []
  for (const box of ms.scene.boxes.values()) out.push(box)
  for (const b of ms.scene.bubbles) {
    const i = out.indexOf(b.box)
    if (i >= 0 && b.scale !== 1)
      out[i] = { ...b.box, w: b.box.w / b.scale, h: b.box.h / b.scale, r: b.box.r / b.scale }
  }
  return out
}

/**
 * Every visible box as it is drawn at zoom k: a cluster bubble grows to bubbleScaleFor(k) times its size, but never
 * beyond the room its concepts took (the same cap as buildScene), so a fit never cuts a bubble off.
 */
function boxesAtZoom(ms: MapScene, k: number): NodeBox[] {
  if (ms.scene.bubbles.length === 0) return [...ms.scene.boxes.values()]
  const want = bubbleScaleFor(k, 1)
  const byId = new Map(ms.concepts.map((c) => [c.id, c]))
  return baseBoxes(ms).map((box) => {
    const b = ms.scene.bubbles.find((x) => x.key === box.id)
    if (!b) return box
    const members = b.conceptIds.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []))
    if (members.length === 0) return box
    const xs = members.map((c) => c.x),
      ys = members.map((c) => c.y)
    const roomW = Math.max(...xs) - Math.min(...xs) + (ms.widths.get(members[0]!.id) ?? box.w)
    const roomH = Math.max(...ys) - Math.min(...ys) + NODE_H
    const s = Math.max(1, Math.min(want, roomW / box.w, roomH / box.h))
    return { ...box, w: box.w * s, h: box.h * s, r: box.r * s }
  })
}

/** The boxes standing for these concept ids (a collapsed concept is represented by its bubble), deduplicated. */
function boxesOf(ms: MapScene, ids: Iterable<Id>): NodeBox[] {
  const keys = new Set<string>()
  for (const id of ids) {
    const key = ms.scene.rep.get(id)
    if (key) keys.add(key)
  }
  return [...keys].flatMap((k) => {
    const box = ms.scene.boxes.get(k)
    if (!box) return []
    const bubble = ms.scene.bubbles.find((b) => b.key === k)
    return [bubble && bubble.scale !== 1 ? { ...box, w: box.w / bubble.scale, h: box.h / bubble.scale } : box]
  })
}

const centreOf = (boxes: readonly NodeBox[]): Point => {
  const b = boundsAround(boxes)!
  return { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 }
}

/** Where a large map opens: its first root and the two levels under it, centred on the root (openViewport). */
function openStart(ms: MapScene): { bounds: ReturnType<typeof boundsAround>; focus?: Point } {
  const root = ms.hierarchy.roots.find((id) => ms.scene.rep.has(id))
  if (!root) return { bounds: null }
  const ids = [root]
  for (const child of ms.hierarchy.childrenOf.get(root) ?? []) {
    ids.push(child)
    ids.push(...(ms.hierarchy.childrenOf.get(child) ?? []))
  }
  const boxes = boxesOf(ms, ids)
  const rootBox = boxesOf(ms, [root])[0]
  return { bounds: boundsAround(boxes), focus: rootBox ? { x: rootBox.x, y: rootBox.y } : undefined }
}

export function MapCanvas({ mapId }: MapCanvasProps) {
  const uid = useId().replace(/:/g, '')
  const ms = useMapScene(mapId)
  const units = useMapUnits(mapId)
  const [registry] = useState(createRegistry)
  const sceneRef = useRef<MapScene>(ms)
  useLayoutEffect(() => {
    sceneRef.current = ms
  }, [ms])

  const stageRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const worldRef = useRef<SVGGElement>(null)
  const rubberRef = useRef<SVGPathElement>(null)
  const zoomLabelRef = useRef<HTMLSpanElement>(null)
  const zoomOutRef = useRef<HTMLButtonElement>(null)
  const zoomInRef = useRef<HTMLButtonElement>(null)
  const headingRef = useRef<HTMLHeadingElement>(null)

  const { conceptId, select } = useMapSelection()
  const selected = conceptId && ms.graph.neighbours.has(conceptId) ? conceptId : null
  const selectedRef = useRef(selected)
  /** The concept just picked on the map itself (click or Enter on its node), as opposed to search or a panel link. */
  const selectedOnMap = useRef<Id | null>(null)
  useLayoutEffect(() => {
    selectedRef.current = selected
  }, [selected])
  const linking = useAppStore((s) => s.linking)
  const linkedKey = useAppStore(selectLinkedKey)
  const depth = useAppStore((s) => s.prefs.focusDepth)
  const mapName = useAppStore((s) => selectView(s).mapById.get(mapId)?.name ?? '')
  const connecting = useMapUi((s) => s.connecting)
  const editor = useMapUi((s) => s.editor)
  const edgeEditor = useMapUi((s) => s.edgeEditor)
  const connectDraft = useMapUi((s) => s.connectDraft)
  const focusEnabled = useMapUi((s) => s.focusEnabled)
  const [shareOpen, setShareOpen] = useState(false)
  const [roving, setRoving] = useState<string | null>(null)
  const [rovingPill, setRovingPill] = useState<string | null>(null)

  // A new map starts clean: no modes or editors carried over from the last one.
  useEffect(() => {
    useMapUi.getState().reset()
    return () => useMapUi.getState().reset()
  }, [mapId])

  const vp = useViewport({
    mapId,
    stageRef,
    svgRef,
    worldRef,
    zoomLabelRef,
    zoomOutRef,
    zoomInRef,
    // Bubbles at their map size: a bubble drawn 8× larger at 9 % would otherwise keep every fit at 9 %.
    getBounds: (k) => boundsAround(boxesAtZoom(sceneRef.current, k)),
    getOpenStart: () => openStart(sceneRef.current),
    getBox: (key) => sceneRef.current.scene.boxes.get(key),
    onBubbleScale: (s) => useMapUi.getState().setBubbleScale(s),
    onGestureStart: (kind) => {
      if (kind === 'pan' || kind === 'drag') useMapUi.getState().closePopovers()
    },
  })
  useWheel(stageRef, vp)

  /* ── modes and focus ─────────────────────────────────────────── */
  const mode: NodeMode = linking
    ? 'link'
    : connecting
      ? connecting.fromId
        ? 'connect-second'
        : 'connect-first'
      : 'normal'
  const focus: FocusResult | null = useMemo(
    () => (selected && focusEnabled && mode === 'normal' ? focusSet(ms.graph, selected, depth) : null),
    [selected, focusEnabled, mode, ms.graph, depth],
  )
  const conceptCount = ms.concepts.length

  // Plan 60 §3 depth change: with the same concept selected, newly lit concepts light up outwards (hop × 40 ms, cap
  // 120 ms). The state still flips in this commit (R6); only the colour transitions wait. The delays are cleared once
  // the ripple has played, so hover and later changes are never delayed.
  const [lastFocus, setLastFocus] = useState({ selected, depth })
  const [rippling, setRippling] = useState(false)
  if (lastFocus.selected !== selected || lastFocus.depth !== depth) {
    setLastFocus({ selected, depth })
    setRippling(lastFocus.selected === selected && selected !== null)
  }
  useEffect(() => {
    if (!rippling) return
    const t = setTimeout(() => setRippling(false), 400)
    return () => clearTimeout(t)
  }, [rippling, depth])
  const ripple = useMemo(
    () => (rippling && selected && focus ? rippleDelays(ms.graph, selected, focus.nodes) : null),
    [rippling, selected, focus, ms.graph],
  )
  const linkedSet = useMemo(() => new Set(linkedKey ? linkedKey.split(',') : []), [linkedKey])

  // The "link made" moment plays on a lit node: a target outside the current focus set stops being faded the moment
  // the link lands (with its new count), not when the panel switches to it a beat later.
  const lastLinked = useAppStore((s) => s.lastLinked)
  const [justLinked, setJustLinked] = useState<Id | null>(null)
  const [seenLinked, setSeenLinked] = useState(lastLinked?.at ?? 0)
  if (lastLinked && lastLinked.at !== seenLinked) {
    setSeenLinked(lastLinked.at)
    setJustLinked(lastLinked.conceptId)
  }
  useEffect(() => {
    if (!justLinked) return
    const t = setTimeout(() => setJustLinked(null), 900)
    return () => clearTimeout(t)
  }, [justLinked, seenLinked])

  // R6 / D16: time from the click (or depth switch) to the frame that shows the new focus.
  useLayoutEffect(() => {
    const t0 = takeFocusStart()
    if (t0 === null) return
    raf(() => record('focus:update', performance.now() - t0, `${conceptCount} concepts`))
  }, [focus, selected, conceptCount])

  /* ── engine: the imperative core every gesture uses ─────────── */
  const actionsRef = useRef<MapActions>(null as unknown as MapActions)
  const [engine] = useState<MapEngine>(() => ({
    vp,
    registry,
    scene: sceneRef,
    stageRef,
    svgRef,
    rubberRef,
    actions: actionsRef,
  }))
  const gestures = usePointerGestures(engine)
  const drop = useMapDrop(engine)

  const anchorOf = useCallback(
    (key: string): Point => {
      const box = sceneRef.current.scene.boxes.get(key)
      vp.refreshStage()
      return box ? vp.toClient({ x: box.x, y: box.y - box.h / 2 }) : { x: 0, y: 0 }
    },
    [vp],
  )

  const addConcept = useCallback(() => {
    const scene = sceneRef.current
    const ui = useMapUi.getState()
    const sel = selected ? scene.scene.boxes.get(selected) : undefined
    const s = vp.refreshStage()
    const near = sel ? { x: sel.x, y: sel.y + 120 } : vp.toMap(s.left + s.w / 2, s.top + s.h / 2)
    const spot = findFreeSpot(scene.scene.boxes.values(), near, { w: 160, h: NODE_H })
    const unitId = selected ? scene.concepts.find((c) => c.id === selected)?.unitId : undefined
    ui.openEditor({ kind: 'create', x: spot.x, y: spot.y, connectFrom: selected, unitId })
  }, [selected, vp])

  const actions: MapActions = {
    activate(key) {
      const s = useAppStore.getState()
      const ui = useMapUi.getState()
      if (isBubbleKey(key)) {
        s.setUnitCollapsed(unitIdOfKey(key), false)
        const name = units.find((u) => u.id === unitIdOfKey(key))?.name ?? ''
        ui.announce(MAP_TEXT.expanded(name))
        return
      }
      if (s.linking) {
        if (linkedSet.has(key)) s.pushToast({ kind: 'info', message: TOAST.alreadyLinked })
        else
          s.proposeLink(
            s.linking.paths.map((path) => ({ status: 'inside', path })),
            key,
            anchorOf(key),
          )
        return
      }
      if (ui.connecting) {
        const from = ui.connecting.fromId
        if (!from) {
          ui.startConnecting(key)
          ui.announce(MAP_TEXT.connectPicked(ms.concepts.find((c) => c.id === key)?.name ?? ''))
        } else if (from !== key) ui.proposeEdge(from, key, anchorOf(key))
        return
      }
      selectedOnMap.current = key
      select(key)
    },
    openEdge(edgeKey, anchor) {
      const scene = sceneRef.current
      if (edgeKey.startsWith('agg:')) {
        const e = scene.scene.edges.find((x) => x.key === edgeKey)
        for (const k of [e?.a, e?.b])
          if (k && isBubbleKey(k)) useAppStore.getState().setUnitCollapsed(unitIdOfKey(k), false)
        return
      }
      useMapUi.getState().openEdgeEditorAt(edgeKey, anchor)
    },
    select,
    clearAll() {
      const ui = useMapUi.getState()
      ui.closePopovers()
      ui.closeEditor()
      if (ui.connecting) {
        ui.cancelConnecting()
        return
      }
      if (useAppStore.getState().linking) return // a stray click keeps link mode; Esc or Cancel leaves it
      if (selected) select(null)
    },
    createAt(p) {
      useMapUi
        .getState()
        .openEditor({ kind: 'create', x: Math.round(p.x), y: Math.round(p.y), connectFrom: null })
    },
    rename(id) {
      useMapUi.getState().openEditor({ kind: 'rename', id })
    },
    startConnectFrom(id) {
      useMapUi.getState().startConnecting(id || null)
    },
    proposeEdge(from, to, anchor) {
      if (from !== to) useMapUi.getState().proposeEdge(from, to, anchor)
    },
    commitMove(id, p) {
      useAppStore.getState().moveConcept(id, Math.round(p.x), Math.round(p.y))
    },
    commitBubbleMove(key, delta) {
      const bubble = sceneRef.current.scene.bubbles.find((b) => b.key === key)
      if (!bubble || (Math.round(delta.x) === 0 && Math.round(delta.y) === 0)) return
      const byId = new Map(sceneRef.current.concepts.map((c) => [c.id, c]))
      useAppStore.getState().moveConcepts(
        bubble.conceptIds.flatMap((id) => {
          const c = byId.get(id)
          return c ? [{ id, x: Math.round(c.x + delta.x), y: Math.round(c.y + delta.y) }] : []
        }),
      )
    },
  }
  useLayoutEffect(() => {
    actionsRef.current = actions
  })

  /* ── keyboard ─────────────────────────────────────────────────── */
  const focusKey = useCallback(
    (key: string) => {
      const el = registry.nodes.get(key)
      if (!el) return
      setRoving(key)
      el.focus({ preventScroll: true })
      vp.ensureVisible(key, { animate: true })
    },
    [registry, vp],
  )
  const focusPill = useCallback(
    (edgeKey: string) => {
      setRovingPill(edgeKey)
      registry.pills.get(edgeKey)?.focus({ preventScroll: true })
    },
    [registry],
  )
  const keyboardCtx = useRef<KeyboardContext>(null as unknown as KeyboardContext)
  useLayoutEffect(() => {
    keyboardCtx.current = {
      engine,
      gestures,
      selected: () => selected,
      select,
      addConcept,
      focusKey,
      focusPill,
    }
  })
  const onKeyDown = useMapKeyboard(keyboardCtx)

  // Esc leaves link / connect mode even when focus is outside the map (the file panel's button, the banner).
  useEffect(() => {
    if (!linking && !connecting) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const ui = useMapUi.getState()
      const s = useAppStore.getState()
      if (ui.connectDraft || s.pendingLink) return
      if (ui.connecting) ui.cancelConnecting()
      else if (s.linking) s.cancelLinking()
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [linking, connecting])

  /* ── D26: focus moves to the banner when a mode starts, back to the trigger when it ends ── */
  const modeKind = linking ? 'link' : connecting ? 'connect' : null
  const returnFocus = useRef<HTMLElement | null>(null)
  const prevMode = useRef<typeof modeKind>(null)
  useEffect(() => {
    const was = prevMode.current
    prevMode.current = modeKind
    if (modeKind && !was) {
      const active = document.activeElement as HTMLElement | null
      returnFocus.current = active && active !== document.body ? active : null
      headingRef.current?.focus({ preventScroll: true })
      useMapUi.getState().announce(modeKind === 'link' ? MAP_TEXT.linkModeOn : MAP_TEXT.connectTitleFirst)
    } else if (!modeKind && was) {
      const back = returnFocus.current
      returnFocus.current = null
      raf(() => {
        const active = document.activeElement
        const lost =
          !active || active === document.body || !!stageRef.current?.parentElement?.contains(active)
        if (lost && back?.isConnected && back.getAttribute('aria-hidden') !== 'true')
          back.focus({ preventScroll: true })
      })
    }
  }, [modeKind])

  /* ── a mode banner never covers a target: nudge the camera down while it shows, and back afterwards ── */
  const bannerNudge = useRef<{ v: ReturnType<typeof vp.get>; dy: number } | null>(null)
  useEffect(() => {
    if (modeKind) {
      if (bannerNudge.current) return
      const s = vp.refreshStage()
      if (s.w === 0) return
      const geo = bannerGeometry(s.w)
      const v = vp.get()
      let top = Infinity
      for (const box of sceneRef.current.scene.boxes.values()) {
        const l = (box.x - box.w / 2) * v.k + v.x,
          r = (box.x + box.w / 2) * v.k + v.x
        const t = (box.y - box.h / 2) * v.k + v.y,
          b = (box.y + box.h / 2) * v.k + v.y
        if (r < geo.left || l > geo.right || b < 0 || t > s.h) continue // not under the banner, or off screen
        top = Math.min(top, t)
      }
      const dy = Math.min(200, geo.bottom + 16 - top)
      if (!Number.isFinite(dy) || dy <= 0) return
      const next = { ...v, y: v.y + dy }
      bannerNudge.current = { v: next, dy }
      vp.set(next, { animate: true, ms: 220 })
    } else if (bannerNudge.current) {
      const { v, dy } = bannerNudge.current
      bannerNudge.current = null
      const now = vp.get()
      // Only undo the nudge if nobody moved the camera meanwhile.
      if (Math.abs(now.x - v.x) < 0.5 && Math.abs(now.y - v.y) < 0.5 && Math.abs(now.k - v.k) < 1e-4)
        vp.set({ ...now, y: now.y - dy }, { animate: true, ms: 220 })
    }
  }, [modeKind, vp])

  /* ── selection side effects: open its cluster, bring it into view, announce ── */
  const firstSelection = useRef(true)
  useEffect(() => {
    const onMap = selectedOnMap.current !== null && selectedOnMap.current === conceptId
    selectedOnMap.current = null
    if (!conceptId) {
      firstSelection.current = false
      return
    }
    const s = useAppStore.getState()
    const c = s.index.concepts.find((x) => x.id === conceptId)
    if (!c || c.mapId !== mapId) return
    if (c.unitId && s.index.units.find((u) => u.id === c.unitId)?.collapsed)
      s.setUnitCollapsed(c.unitId, false)
    if (!firstSelection.current) {
      // At far detail every title is hidden: a selection made elsewhere (search, a panel link, the URL) brings it and
      // its neighbours up to a readable zoom. A click or Enter on a node the person can already see keeps the
      // overview they chose, so focus mode still shows what fades across the whole map (R6).
      if (vp.lod() === 'far' && !onMap) {
        const scene = sceneRef.current
        const keys = [conceptId, ...(scene.graph.neighbours.get(conceptId) ?? [])]
        const box = scene.scene.boxes.get(conceptId)
        vp.frame(boundsAround(boxesOf(scene, keys)), { minK: LEGIBLE_K, focus: box, ms: 280 })
      } else vp.ensureVisible(conceptId, { animate: true })
    }
    firstSelection.current = false
  }, [conceptId, mapId, vp])

  /* ── clusters: the camera follows a unit opening or the map collapsing, so the result is readable (R8) ── */
  const collapsedKey = units
    .filter((u) => u.collapsed)
    .map((u) => u.id)
    .join(',')
  const lastCollapsed = useRef<{ key: string; saved: Map<Id, ReturnType<typeof vp.get>> } | null>(null)
  useEffect(() => {
    const prev = lastCollapsed.current
    const saved = prev?.saved ?? new Map<Id, ReturnType<typeof vp.get>>()
    lastCollapsed.current = { key: collapsedKey, saved }
    if (!prev || prev.key === collapsedKey) return // first render, or nothing changed
    const was = new Set(prev.key ? prev.key.split(',') : [])
    const now = new Set(collapsedKey ? collapsedKey.split(',') : [])
    const opened = [...was].filter((id) => !now.has(id))
    const closed = [...now].filter((id) => !was.has(id))
    const scene = sceneRef.current
    const members = (unitId: Id) => scene.concepts.filter((c) => c.unitId === unitId).map((c) => c.id)
    if (opened.length === 1 && closed.length === 0) {
      // One bubble opened (click, Enter, spring-load, selecting inside it): frame its concepts at a readable zoom.
      saved.set(opened[0]!, vp.get())
      const ids = members(opened[0]!)
      const sel = selectedRef.current
      const focusBox = sel && ids.includes(sel) ? scene.scene.boxes.get(sel) : undefined
      vp.frame(boundsAround(boxesOf(scene, ids)), { minK: LEGIBLE_K, focus: focusBox })
      return
    }
    if (closed.length === 1 && opened.length === 0 && saved.has(closed[0]!)) {
      // The bubble that was just opened closes again: put the camera back where it was.
      vp.set(saved.get(closed[0]!)!, { animate: true, ms: 320 })
      saved.delete(closed[0]!)
      return
    }
    if (closed.length > 0 && opened.length === 0) {
      // "Cluster concepts": the bubbles plus the unit kept open, centred on that unit when it all does not fit.
      saved.clear()
      const open = units.filter((u) => !u.collapsed).flatMap((u) => members(u.id))
      const keep = boxesOf(scene, open)
      vp.frame(open.length ? boundsAround(baseBoxes(scene)) : vp.fitBounds(), {
        minK: open.length ? LEGIBLE_K : undefined,
        focus: keep.length ? centreOf(keep) : undefined,
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [collapsedKey, ms.scene])
  useEffect(() => {
    if (!selected) return
    const name = ms.concepts.find((c) => c.id === selected)?.name ?? ''
    const related = focus ? focus.nodes.size - 1 : 0
    useMapUi.getState().announce(MAP_TEXT.selected(name, related))
    // Announce on selection only; depth changes announce themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected])

  /* ── module-level handle for openEdgeEditor / getNodeClientRect ── */
  useEffect(() => {
    const handle: ActiveMapHandle = {
      mapId,
      nodeElement: (id) => registry.nodes.get(id) ?? null,
      edgeAnchor(edgeId) {
        const scene = sceneRef.current
        const pill = registry.pills.get(edgeId)
        if (pill && scene.geo.has(edgeId)) {
          const r = pill.getBoundingClientRect()
          if (r.width > 0) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
          vp.refreshStage()
          return vp.toClient(scene.geo.get(edgeId)!.pill)
        }
        const s = useAppStore.getState()
        const edge = s.index.edges.find((e) => e.id === edgeId && e.mapId === mapId)
        if (!edge) return null
        for (const id of [edge.from, edge.to]) {
          const unitId = s.index.concepts.find((c) => c.id === id)?.unitId
          if (unitId && s.index.units.find((u) => u.id === unitId)?.collapsed)
            s.setUnitCollapsed(unitId, false)
        }
        return 'pending'
      },
    }
    setActiveMap(handle)
    return () => setActiveMap(null, handle)
  }, [mapId, registry, vp])

  useLinkPulse(
    registry,
    useMemo(() => new Set(ms.concepts.map((c) => c.id)), [ms.concepts]),
  )

  /* ── toolbar actions ──────────────────────────────────────────── */
  const clustered = units.some((u) => u.collapsed)
  const onCluster = () => {
    const s = useAppStore.getState()
    const ui = useMapUi.getState()
    if (clustered) {
      s.setAllUnitsCollapsed(mapId, false)
      return
    }
    if (units.length > 0) {
      const keep = selected ? ms.concepts.find((c) => c.id === selected)?.unitId : undefined
      s.setAllUnitsCollapsed(mapId, true, keep)
      ui.announce(MAP_TEXT.collapsed)
      return
    }
    const groups = branchUnits(ms.concepts, ms.hierarchy, 2)
    if (groups.length === 0) {
      s.pushToast({ kind: 'info', message: MAP_TEXT.smallEnough })
      return
    }
    s.commit(
      MAP_TEXT.groupBranches,
      (d) => {
        for (const g of groups) {
          const id = newId('u')
          d.units.push({ id, mapId, name: g.name, collapsed: !(selected && g.conceptIds.includes(selected)) })
          for (const c of d.concepts) if (g.conceptIds.includes(c.id)) c.unitId = id
        }
      },
      { toast: MAP_TEXT.grouped(groups.length) },
    )
  }
  const onConnect = () => {
    const ui = useMapUi.getState()
    if (ui.connecting) {
      ui.cancelConnecting()
      return
    }
    // The toolbar stays usable in link mode (D7): Connect switches modes instead of stacking a second one.
    if (useAppStore.getState().linking) useAppStore.getState().cancelLinking()
    ui.startConnecting(selected)
  }

  const tidy = () => {
    const scene = sceneRef.current
    const s = useAppStore.getState()
    if (s.readOnly) {
      s.pushToast({ kind: 'info', message: STORE_TOAST.readOnly })
      return
    }
    const targets = layoutMap({
      concepts: scene.concepts,
      edges: s.index.edges.filter((e) => e.mapId === mapId),
      units,
      widthOf: (c) => scene.widths.get(c.id) ?? 160,
    })
    const finish = () => {
      restoreGeometry(engine, scene.scene.boxes.keys())
      s.moveConcepts([...targets].map(([id, p]) => ({ id, x: p.x, y: p.y })))
      const top = useAppStore.getState().past.at(-1)
      useAppStore.getState().pushToast({
        kind: 'success',
        message: MAP_TEXT.tidied,
        ...(top ? { action: 'undo' as const, historyId: top.id } : {}),
      })
      raf(() => raf(() => vp.fit({ animate: true })))
    }
    if (prefersReducedMotion()) {
      finish()
      return
    }
    const start = performance.now()
    const goal = (key: string): Point | undefined => {
      if (!isBubbleKey(key)) return targets.get(key)
      const b = scene.scene.bubbles.find((x) => x.key === key)
      const pts = b?.conceptIds.flatMap((id) => (targets.has(id) ? [targets.get(id)!] : [])) ?? []
      return pts.length ? centroid(pts) : undefined
    }
    const step = (now: number) => {
      const t = easeOutCubic(Math.min(1, (now - start) / TIDY_MS))
      writeAll(engine, (key) => {
        const from = scene.scene.boxes.get(key)
        const to = goal(key)
        return from && to ? { x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t } : undefined
      })
      if (t < 1) raf(step)
      else finish()
    }
    raf(step)
  }

  /* ── render data ──────────────────────────────────────────────── */
  const enter = useEnterAnimations(ms.scene)
  const expandWait = useMemo(
    () => expandDelays([...enter.nodes].filter(([, plan]) => plan.kind === 'expand').map(([id]) => id)),
    [enter],
  )
  // Link / connect mode: the "+" badges pop in left to right (plan 60 §3).
  const badgeWait = useMemo(
    () =>
      mode === 'normal'
        ? null
        : badgeDelays(
            ms.scene.concepts.flatMap((c) => {
              const box = ms.scene.boxes.get(c.id)
              return box ? [{ key: c.id, x: box.x }] : []
            }),
          ),
    [mode, ms.scene],
  )
  const conceptById = useMemo(() => new Map(ms.concepts.map((c) => [c.id, c])), [ms.concepts])
  const nameOf = useCallback((id: Id) => conceptById.get(id)?.name ?? '', [conceptById])
  const edgeById = useAppStore((s) => s.index.edges)
  const edgeLookup = useMemo(() => new Map(edgeById.map((e) => [e.id, e])), [edgeById])

  const tabKey =
    (selected && ms.scene.rep.get(selected)) ||
    (roving && ms.scene.boxes.has(roving) ? roving : null) ||
    ms.order[0] ||
    null
  const pillTab = rovingPill && ms.geo.has(rovingPill) ? rovingPill : (ms.geo.keys().next().value ?? null)

  const bright = (key: string): boolean => {
    if (!focus) return true
    if (!isBubbleKey(key)) return focus.nodes.has(key)
    const b = ms.scene.bubbles.find((x) => x.key === key)
    return !!b?.conceptIds.some((id) => focus.nodes.has(id))
  }

  const edges = ms.scene.edges.flatMap((e) => {
    const g = ms.geo.get(e.key)
    if (!g) return []
    const agg = e.key.startsWith('agg:')
    let state: EdgeFocus = 'default'
    if (focus) {
      if (e.edgeIds.some((id) => focus.trail.has(id))) state = 'trail'
      else if (agg) state = bright(e.a) && bright(e.b) ? 'default' : 'dim'
      else state = focus.edges.has(e.key) ? 'default' : 'dim'
    }
    const edge = edgeLookup.get(e.key)
    const hopDelay = ripple && state !== 'dim' ? Math.max(ripple.get(e.a) ?? 0, ripple.get(e.b) ?? 0) : 0
    const enterKind = !enter.edges.has(e.key)
      ? null
      : enter.nodes.get(e.a)?.kind === 'expand' || enter.nodes.get(e.b)?.kind === 'expand'
        ? 'fade'
        : 'draw'
    const ariaLabel = agg
      ? MAP_TEXT.expandAgg(e.label)
      : MAP_TEXT.editEdge(edge ? edgeSentence(edge, nameOf) : e.label)
    return [
      <MapEdge
        key={e.key}
        edgeKey={e.key}
        d={g.d}
        head={g.head}
        tail={g.tail}
        pillX={g.pill.x}
        pillY={g.pill.y}
        pillW={g.pillW}
        label={g.label}
        fullLabel={g.fullLabel}
        focus={state}
        agg={agg}
        tabIndex={mode === 'normal' && e.key === pillTab ? 0 : -1}
        ariaLabel={ariaLabel}
        enter={enterKind}
        hopDelay={hopDelay}
        registry={registry}
      />,
    ]
  })

  const nodeFor = (id: Id) => {
    const c = conceptById.get(id)
    const box = ms.scene.boxes.get(id)
    if (!c || !box) return null
    let nf: NodeFocus = 'default'
    if (id === selected) nf = 'selected'
    else if (focus && !focus.nodes.has(id) && id !== justLinked) nf = 'dim'
    else if (focus && focus.path.includes(id)) nf = 'trail'
    const linked = mode === 'link' && linkedSet.has(id)
    const origin = mode === 'connect-second' && connecting?.fromId === id
    const target = mode !== 'normal' && !linked && !origin
    const plan = enter.nodes.get(id)
    return (
      <MapNode
        key={id}
        id={id}
        name={c.name}
        title={ms.titles.get(id) ?? c.name}
        x={box.x}
        y={box.y}
        w={box.w}
        focus={nf}
        mode={mode}
        linked={linked}
        origin={origin}
        tabIndex={mode === 'normal' ? (tabKey === id ? 0 : -1) : target ? 0 : -1}
        degree={ms.degree.get(id) ?? 0}
        enter={plan?.kind ?? null}
        fx={plan?.from.x ?? 0}
        fy={plan?.from.y ?? 0}
        enterDelay={expandWait.get(id) ?? 0}
        badgeDelay={target ? (badgeWait?.get(id) ?? 0) : 0}
        hopDelay={nf !== 'dim' ? (ripple?.get(id) ?? 0) : 0}
        descId={`${uid}-d-${id}`}
        registry={registry}
      />
    )
  }
  const bubbleFor = (key: string) => {
    const b = ms.scene.bubbles.find((x) => x.key === key)
    if (!b) return null
    const w = b.box.w / b.scale
    return (
      <ClusterBubble
        key={key}
        bubbleKey={key}
        unitId={b.unitId}
        name={b.name}
        title={truncateToWidth(b.name, w - BUBBLE_PAD_X, measure.bubble)}
        members={b.conceptIds.join(',')}
        x={b.box.x}
        y={b.box.y}
        w={w}
        scale={b.scale}
        bright={bright(key)}
        tabIndex={mode === 'normal' ? (tabKey === key ? 0 : -1) : 0}
        enter={enter.bubbles.has(key)}
        registry={registry}
      />
    )
  }
  const keys =
    mode === 'normal'
      ? [...ms.scene.concepts.map((c) => c.id), ...ms.scene.bubbles.map((b) => b.key)]
      : ms.order
  const nodes = keys.map((k) => (isBubbleKey(k) ? bubbleFor(k) : nodeFor(k)))

  /* ── banner ───────────────────────────────────────────────────── */
  const linkFileName = useAppStore((s) => {
    const p = s.linking?.paths
    if (!p || p.length !== 1) return null
    return selectView(s).fileByPath.get(p[0]!)?.name ?? p[0]!.split('/').pop() ?? ''
  })
  let banner: BannerContent | null = null
  if (linking)
    banner = {
      kind: 'link',
      title: LINKING.bannerTitle,
      body:
        linkFileName !== null ? (
          <>
            Link <b className="font-bold text-mint">{linkFileName}</b> without making a copy.
          </>
        ) : (
          MAP_TEXT.linkBodyMany(linking.paths.length)
        ),
    }
  else if (connecting)
    banner = connecting.fromId
      ? {
          kind: 'connect',
          title: MAP_TEXT.connectTitleSecond,
          body: MAP_TEXT.connectBody(nameOf(connecting.fromId)),
        }
      : { kind: 'connect', title: MAP_TEXT.connectTitleFirst, body: MAP_TEXT.connectBodyFirst }
  const cancelMode = () => {
    if (useMapUi.getState().connecting) useMapUi.getState().cancelConnecting()
    else useAppStore.getState().cancelLinking()
  }

  /* ── editor anchor ────────────────────────────────────────────── */
  let editorAt: { x: number; y: number; w: number } | null = null
  let editorName = ''
  if (editor?.kind === 'create') editorAt = { x: editor.x, y: editor.y, w: 180 }
  else if (editor?.kind === 'rename') {
    const box = ms.scene.boxes.get(editor.id)
    if (box) editorAt = { x: box.x, y: box.y, w: box.w }
    editorName = nameOf(editor.id)
  }
  const editorAtKey = editorAt ? `${editorAt.x},${editorAt.y},${editorAt.w}` : ''
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableEditorAt = useMemo(() => editorAt, [editorAtKey])

  const hintText = mode === 'link' ? LINKING.hint : mode === 'normal' ? MAP_TEXT.hint : MAP_TEXT.connectHint

  return (
    <div
      className="map-root @container absolute inset-0 overflow-hidden bg-canvas"
      onKeyDown={onKeyDown}
      data-map-id={mapId}
    >
      <MapHeader
        mapId={mapId}
        titleHidden={!!banner}
        clustered={clustered}
        connecting={!!connecting}
        onCluster={onCluster}
        onConnect={onConnect}
        onAddConcept={addConcept}
        onShare={() => setShareOpen(true)}
      />
      <ModeBanner ref={headingRef} content={banner} />

      <div
        ref={stageRef}
        className="map-stage absolute inset-0 paper-dots"
        data-testid="map-viewport"
        onPointerDown={gestures.onPointerDown}
        onPointerMove={gestures.onPointerMove}
        onPointerUp={gestures.onPointerUp}
        onPointerCancel={gestures.onPointerCancel}
        onLostPointerCapture={gestures.onLostPointerCapture}
        onPointerOver={gestures.onPointerOver}
        onPointerLeave={gestures.onPointerLeave}
        {...drop}
        onFocus={(e) => {
          const t = e.target as Element
          const key = t.getAttribute?.('data-map-key')
          if (key && mode === 'normal') setRoving(key)
          // Keyboard focus always lands on something you can see and read: Tab in link mode can reach a target
          // anywhere on a large map, so the camera follows it (and zooms in when the target is a speck).
          if (key && isKeyboardFocus(t)) {
            const box = sceneRef.current.scene.boxes.get(key)
            const tiny = !!box && box.w * vp.get().k < 60
            vp.ensureVisible(key, { animate: true, minK: mode !== 'normal' && tiny ? LEGIBLE_K : undefined })
          }
          if (t.classList?.contains('map-pill')) {
            const ek = t.closest('[data-edge-key]')?.getAttribute('data-edge-key')
            if (ek) setRovingPill(ek)
          }
        }}
      >
        <svg
          ref={svgRef}
          className="map-svg"
          role="group"
          aria-roledescription={MAP_TEXT.roleDescription}
          aria-label={MAP_TEXT.svgLabel(mapName)}
          aria-describedby={`${uid}-help`}
          data-lod="near"
          data-mode={mode}
        >
          <g ref={worldRef} className="map-world">
            <g className="map-edges">{edges}</g>
            <g className="map-nodes">{nodes}</g>
            <g className="map-overlay" aria-hidden="true">
              <path ref={rubberRef} className="map-rubber" d="" />
            </g>
          </g>
        </svg>
      </div>

      <ModeBannerActions open={!!banner} onCancel={cancelMode} />

      {editor && stableEditorAt && (
        <NodeNameEditor
          key={editor.kind === 'rename' ? `r:${editor.id}` : `c:${editor.x},${editor.y}`}
          mapId={mapId}
          editor={editor}
          vp={vp}
          at={stableEditorAt}
          initialName={editorName}
          connectName={editor.kind === 'create' && editor.connectFrom ? nameOf(editor.connectFrom) : null}
          onClose={() => useMapUi.getState().closeEditor()}
          onCreated={(id) => select(id)}
        />
      )}

      {ms.concepts.length === 0 && !editor && <EmptyMap onAdd={addConcept} />}

      <MapControls
        mapId={mapId}
        selectedId={selected}
        zoomLabelRef={zoomLabelRef}
        zoomOutRef={zoomOutRef}
        zoomInRef={zoomInRef}
        onZoomOut={() => vp.zoomBy(1 / 1.25)}
        onZoomIn={() => vp.zoomBy(1.25)}
        onReset={() => vp.zoomTo100()}
        onFit={() => vp.fit({ animate: true })}
        onTidy={tidy}
      />

      <p
        className={cn(
          'pointer-events-none absolute right-5 bottom-5 z-(--z-map-overlay) hidden items-center gap-1.5 text-xs text-mist-700 @min-[860px]:flex',
        )}
        aria-hidden="true"
      >
        <MousePointer2 className="size-3.5" strokeWidth={1.75} />
        {hintText}
      </p>

      <p id={`${uid}-help`} className="sr-only">
        {MAP_TEXT.help(ms.concepts.length, ms.graph.edges.length)}
      </p>
      <MapLiveRegion />

      {edgeEditor && (
        <EdgeEditor
          key={edgeEditor.edgeId}
          edgeId={edgeEditor.edgeId}
          anchor={edgeEditor.anchor}
          onClose={() => {
            useMapUi.getState().closePopovers()
            raf(() => registry.pills.get(edgeEditor.edgeId)?.focus({ preventScroll: true }))
          }}
        />
      )}
      {connectDraft && (
        <ConnectPopover
          key={`${connectDraft.from}>${connectDraft.to}`}
          from={connectDraft.from}
          to={connectDraft.to}
          anchor={connectDraft.anchor}
          onClose={() => useMapUi.getState().closePopovers()}
        />
      )}
      {shareOpen && <ShareMapDialog mapId={mapId} open={shareOpen} onOpenChange={setShareOpen} />}
    </div>
  )
}
