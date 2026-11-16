// src/features/map/hooks/useViewport.ts — the camera (plan 30 §4). The current viewport lives in a closure, never in
// React state: every frame writes ONE transform attribute on the world group (plus the dot background, the LOD flag and
// the zoom label) inside requestAnimationFrame. React hears about the viewport only when a gesture ends (setViewport).
import { useLayoutEffect, useState, type RefObject } from 'react'
import type { Bounds, NodeBox, Point } from '@/lib/graph/geometry'
import {
  FIT_MAX_K,
  FIT_PADDING,
  MAX_K,
  MIN_K,
  bubbleScaleFor,
  easeOutCubic,
  ensureVisible as ensureVisibleMath,
  fitViewport,
  frameViewport,
  openViewport,
  textBoost,
  isViewport,
  lerpViewport,
  lodFor,
  mapToScreen,
  panBy as panByMath,
  resizeViewport,
  screenToMap,
  zoomAt,
  zoomPercent,
  zoomTo,
  type BubbleScale,
  type Lod,
} from '@/lib/graph/viewport'
import type { Id, Viewport } from '@/lib/model/types'
import { prefersReducedMotion } from '@/lib/motion'
import { useAppStore } from '@/lib/store'

export type GestureKind = 'pan' | 'zoom' | 'drag' | 'connect'
export const TWEEN_MS = 220
export const GESTURE_IDLE_MS = 150
export const SAVE_DELAY_MS = 300
export const BUBBLE_DELAY_MS = 120

export interface StageRect {
  w: number
  h: number
  left: number
  top: number
}

export interface ViewportController {
  get(): Viewport
  schedule(v: Viewport): void
  set(v: Viewport, o?: { animate?: boolean; ms?: number }): void
  zoomBy(factor: number, anchor?: Point): void
  zoomTo100(): void
  fit(o?: { animate?: boolean }): void
  panBy(dx: number, dy: number): void
  ensureVisible(key: string, o?: { animate?: boolean; minK?: number }): void
  /** Frame `bounds` at a zoom between minK and maxK (see frameViewport); no-op without a measured stage. */
  frame(
    bounds: Bounds | null,
    o?: { minK?: number; maxK?: number; focus?: Point; animate?: boolean; ms?: number },
  ): void
  /** The whole scene's bounds as a fit would show them (bubble growth settled). */
  fitBounds(): Bounds | null
  stage(): StageRect
  refreshStage(): StageRect
  toMap(clientX: number, clientY: number): Point
  toClient(p: Point): Point
  subscribe(fn: (v: Viewport) => void): () => void
  gestureStarted(kind: GestureKind): void
  gestureTouched(): void
  gestureEnded(): void
  gesture(): GestureKind | null
  lod(): Lod
}

export interface ViewportOptions {
  mapId: Id
  stageRef: RefObject<HTMLDivElement | null>
  svgRef: RefObject<SVGSVGElement | null>
  worldRef: RefObject<SVGGElement | null>
  zoomLabelRef: RefObject<HTMLElement | null>
  zoomOutRef: RefObject<HTMLButtonElement | null>
  zoomInRef: RefObject<HTMLButtonElement | null>
  /** Bounds of the scene as drawn at zoom `k` (cluster bubbles grow as the map shrinks, so the answer depends on k). */
  getBounds(k: number): Bounds | null
  /** Where a map with no saved camera opens when the whole map would be too small to read (openViewport). */
  getOpenStart?(): { bounds: Bounds | null; focus?: Point }
  getBox(key: string): NodeBox | undefined
  onBubbleScale(s: BubbleScale): void
  onGestureStart?(kind: GestureKind): void
}

const raf: (cb: FrameRequestCallback) => number = (cb) =>
  typeof window.requestAnimationFrame === 'function'
    ? window.requestAnimationFrame(cb)
    : (setTimeout(() => cb(performance.now()), 16) as unknown as number)
const caf = (id: number) =>
  typeof window.cancelAnimationFrame === 'function' ? window.cancelAnimationFrame(id) : clearTimeout(id)
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places
const mod = (n: number, m: number) => ((n % m) + m) % m

export function createViewportController(initial: ViewportOptions): ViewportController & {
  /** The newest options (callbacks close over the latest render); called from a layout effect. */
  setOptions(next: ViewportOptions): void
  init(): void
  resized(): void
  dispose(): void
} {
  let current: Viewport = { x: 0, y: 0, k: 1 }
  let pending: Viewport | null = null
  let frame = 0
  let tween = 0
  let lod: Lod = 'near'
  let bubble: BubbleScale = 1
  let boost = 1
  let stageRect: StageRect = { w: 0, h: 0, left: 0, top: 0 }
  let needsFit = false
  /** The camera is still the automatic first view (nobody has moved it): a stage resize re-frames instead of panning. */
  let fresh = false
  let gesture: GestureKind | null = null
  let idleTimer: ReturnType<typeof setTimeout> | undefined
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  let bubbleTimer: ReturnType<typeof setTimeout> | undefined
  const subscribers = new Set<(v: Viewport) => void>()
  let options = initial
  const o = () => options

  function apply(v: Viewport) {
    current = v
    const { worldRef, stageRef, svgRef, zoomLabelRef, zoomOutRef, zoomInRef } = o()
    worldRef.current?.setAttribute(
      'transform',
      `translate(${round(v.x, 2)} ${round(v.y, 2)}) scale(${round(v.k, 5)})`,
    )
    const stage = stageRef.current
    if (stage) {
      let p = 20 * v.k
      while (p < 14) p *= 2
      while (p >= 28) p /= 2
      stage.style.backgroundSize = `${round(p, 2)}px ${round(p, 2)}px`
      stage.style.backgroundPosition = `${round(mod(v.x, p), 2)}px ${round(mod(v.y, p), 2)}px`
    }
    const nextLod = lodFor(v.k, lod)
    if (nextLod !== lod || svgRef.current?.dataset.lod !== nextLod) {
      lod = nextLod
      if (svgRef.current) svgRef.current.dataset.lod = lod
    }
    // Secondary text stays 12 px on screen down to LEGIBLE_K; the variable moves in 0.05 steps, not every frame.
    const nextBoost = textBoost(v.k)
    if (svgRef.current && (nextBoost !== boost || !svgRef.current.style.getPropertyValue('--text-boost'))) {
      boost = nextBoost
      svgRef.current.style.setProperty('--text-boost', String(boost))
    }
    if (zoomLabelRef.current) zoomLabelRef.current.textContent = zoomPercent(v.k)
    if (zoomOutRef.current) zoomOutRef.current.disabled = v.k <= MIN_K + 1e-6
    if (zoomInRef.current) zoomInRef.current.disabled = v.k >= MAX_K - 1e-6
    subscribers.forEach((fn) => fn(v))
  }

  function flush() {
    frame = 0
    if (pending) {
      const v = pending
      pending = null
      apply(v)
    }
  }

  function schedule(v: Viewport) {
    pending = v
    if (!frame) frame = raf(flush)
  }

  function stopTween() {
    if (tween) caf(tween)
    tween = 0
  }

  function writeK() {
    const stage = o().stageRef.current
    if (stage) stage.dataset.k = current.k.toFixed(2)
  }

  function save() {
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      const { mapId } = o()
      useAppStore
        .getState()
        .setViewport(mapId, { x: round(current.x, 1), y: round(current.y, 1), k: round(current.k, 3) })
    }, SAVE_DELAY_MS)
  }

  function settleBubbles() {
    clearTimeout(bubbleTimer)
    const next = bubbleScaleFor(current.k, bubble)
    if (next === bubble) return
    bubbleTimer = setTimeout(() => {
      bubble = next
      o().onBubbleScale(next)
    }, BUBBLE_DELAY_MS)
  }

  /** The end of any camera change: data-k (D7), the saved viewport and the bubble size follow once. */
  function finish() {
    clearTimeout(idleTimer)
    if (pending) flush()
    gesture = null
    const svg = o().svgRef.current
    if (svg) delete svg.dataset.gesture
    writeK()
    save()
    settleBubbles()
  }

  function gestureStarted(kind: GestureKind) {
    if (kind !== 'zoom' || !tween) fresh = false
    stopTween()
    clearTimeout(saveTimer)
    clearTimeout(bubbleTimer)
    if (gesture !== kind) {
      gesture = kind
      const svg = o().svgRef.current
      if (svg) svg.dataset.gesture = kind
      o().onGestureStart?.(kind)
    }
  }

  function gestureTouched() {
    clearTimeout(idleTimer)
    idleTimer = setTimeout(finish, GESTURE_IDLE_MS)
  }

  function set(v: Viewport, opt: { animate?: boolean; ms?: number; auto?: boolean } = {}) {
    if (!opt.auto) fresh = false
    stopTween()
    const from = pending ?? current
    pending = null
    if (!opt.animate || prefersReducedMotion()) {
      apply(v)
      finish()
      return
    }
    const ms = opt.ms ?? TWEEN_MS
    const start = performance.now()
    const keep = fresh
    gestureStarted('zoom')
    fresh = keep
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms)
      apply(lerpViewport(from, v, easeOutCubic(t)))
      if (t < 1) tween = raf(step)
      else {
        tween = 0
        finish()
      }
    }
    tween = raf(step)
  }

  function refreshStage(): StageRect {
    const el = o().stageRef.current
    if (el) {
      const r = el.getBoundingClientRect()
      stageRect = { w: r.width, h: r.height, left: r.left, top: r.top }
    }
    return stageRect
  }

  const centre = (): Point => ({ x: stageRect.w / 2, y: stageRect.h / 2 })
  const get = () => pending ?? current

  /** The fit of a scene whose size depends on the zoom: settle k in a few rounds (bubbles grow, the fit shrinks…). */
  function settledBounds(): Bounds | null {
    let k = 1
    let bounds = o().getBounds(k)
    for (let i = 0; i < 4; i++) {
      const next = fitViewport(bounds, stageRect, FIT_PADDING, FIT_MAX_K).k
      if (Math.abs(next - k) < 1e-3) break
      k = next
      bounds = o().getBounds(k)
    }
    return bounds
  }

  function fit(opt: { animate?: boolean } = {}) {
    refreshStage()
    if (stageRect.w === 0 || stageRect.h === 0) {
      needsFit = true
      return
    }
    set(fitViewport(settledBounds(), stageRect, FIT_PADDING, FIT_MAX_K), opt)
  }

  /** The first view: the whole map when it is legible, else its start (openViewport). */
  function openFit() {
    refreshStage()
    if (stageRect.w === 0 || stageRect.h === 0) {
      needsFit = true
      return
    }
    const start = o().getOpenStart?.()
    set(openViewport(settledBounds(), start?.bounds ?? null, stageRect, start?.focus, FIT_PADDING), {
      auto: true,
    })
    fresh = true
  }

  return {
    get,
    schedule,
    set,
    zoomBy: (factor, anchor) => set(zoomAt(get(), anchor ?? centre(), factor), { animate: true }),
    zoomTo100: () => set(zoomTo(get(), centre(), 1), { animate: true }),
    fit,
    panBy: (dx, dy) => set(panByMath(get(), dx, dy), { animate: true }),
    ensureVisible(key, opt = {}) {
      const box = o().getBox(key)
      if (!box) return
      refreshStage()
      if (stageRect.w === 0) return
      let v = get()
      // Too small to read (link-mode Tab across a large map): zoom in around the box first.
      if (opt.minK !== undefined && v.k < opt.minK) {
        const at = mapToScreen(v, box)
        v = zoomTo(v, at, opt.minK)
        v = { ...v, x: v.x + stageRect.w / 2 - at.x, y: v.y + stageRect.h / 2 - at.y }
      }
      const next = ensureVisibleMath(v, box, stageRect, 64)
      if (next !== get()) set(next, { animate: opt.animate ?? true, ms: 280 })
    },
    frame(bounds, opt = {}) {
      refreshStage()
      if (stageRect.w === 0 || stageRect.h === 0 || !bounds) return
      const next = frameViewport(bounds, stageRect, {
        minK: opt.minK,
        maxK: opt.maxK,
        focus: opt.focus,
        padding: FIT_PADDING,
      })
      set(next, { animate: opt.animate ?? true, ms: opt.ms ?? 320 })
    },
    fitBounds: () => {
      refreshStage()
      return settledBounds()
    },
    stage: () => stageRect,
    refreshStage,
    toMap: (cx, cy) => screenToMap(get(), { x: cx - stageRect.left, y: cy - stageRect.top }),
    toClient(p) {
      const s = mapToScreen(get(), p)
      return { x: s.x + stageRect.left, y: s.y + stageRect.top }
    },
    subscribe(fn) {
      subscribers.add(fn)
      return () => subscribers.delete(fn)
    },
    gestureStarted,
    gestureTouched,
    gestureEnded: finish,
    gesture: () => gesture,
    lod: () => lod,
    init() {
      refreshStage()
      const stored = useAppStore.getState().local.viewports[o().mapId]
      bubble = 1
      if (isViewport(stored)) {
        apply(stored)
        writeK()
        bubble = bubbleScaleFor(stored.k, 1)
        if (bubble !== 1) o().onBubbleScale(bubble)
      } else {
        apply({ x: stageRect.w / 2, y: stageRect.h / 2, k: 1 })
        writeK()
        openFit()
      }
    },
    resized() {
      const before = stageRect
      const after = refreshStage()
      if (after.w === 0 || after.h === 0) return
      if (needsFit) {
        needsFit = false
        openFit()
        return
      }
      if (before.w === after.w && before.h === after.h) return
      if (before.w === 0 || before.h === 0) return
      if (fresh) {
        // The layout settled after the first frame (panel width, stacked layout, browser zoom): frame it again.
        openFit()
        return
      }
      stopTween()
      apply(resizeViewport(get(), before, after))
      save()
    },
    setOptions(next) {
      options = next
    },
    dispose() {
      stopTween()
      if (frame) caf(frame)
      clearTimeout(idleTimer)
      clearTimeout(bubbleTimer)
      // A pending save still runs: the viewport of a map that was just left is kept.
    },
  }
}

export function useViewport(options: ViewportOptions): ViewportController {
  const [controller] = useState(() => createViewportController(options))
  useLayoutEffect(() => {
    controller.setOptions(options)
  })

  useLayoutEffect(() => {
    controller.init()
    const stage = options.stageRef.current
    let ro: ResizeObserver | null = null
    if (stage && typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => controller.resized())
      ro.observe(stage)
    }
    const onWindowResize = () => controller.resized()
    window.addEventListener('resize', onWindowResize)
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', onWindowResize)
      controller.dispose()
    }
    // The controller lives as long as the canvas (MapCanvas is keyed by mapId).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [controller])

  return controller
}
