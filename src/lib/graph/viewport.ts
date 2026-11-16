// src/lib/graph/viewport.ts — pan / zoom maths. A Viewport { x, y, k } maps map units to stage pixels:
// screen = map × k + (x, y), i.e. the world group carries `translate(x, y) scale(k)`. Pure: no DOM.
import type { Bounds, NodeBox, Point, Size } from '@/lib/graph/geometry'
import type { Viewport } from '@/lib/model/types'

export const MIN_K = 0.05
export const MAX_K = 2.5
export const ZOOM_STEP = 1.25 // the − / + buttons and the + / − keys
export const WHEEL_ZOOM_RATE = 0.0018 // one 100 px wheel notch = ×1.2 (or ÷1.2)
export const WHEEL_MAX_DELTA = 240
export const PINCH_MAX_DELTA = 30
export const DRAG_THRESHOLD_PX = 4 // R5: travel of more than 4 screen px turns a press into a drag
export const KEY_PAN_PX = 64
export const NUDGE_UNITS = 16 // Shift + arrow moves the focused concept
export const FIT_MAX_K = 1 // fit never enlarges a small map beyond 100 %
export const FIT_PADDING = { top: 104, right: 40, bottom: 84, left: 40 } // keeps the caption and the control bar clear
export const LOD_FAR_BELOW = 0.38 // hysteresis: near → far below 0.38, far → near above 0.42
export const LOD_NEAR_ABOVE = 0.42
/**
 * The smallest zoom at which the map is read comfortably: 15 px titles land at 12 px on screen, and the 12 px secondary
 * text (label pills, "4 files", bubble lines) is boosted by textBoost() so it lands at 12 px too. Opening a map,
 * selecting at far detail, opening a cluster and keyboard focus in link mode never leave the camera below it.
 */
export const LEGIBLE_K = 0.8
export const BUBBLE_TARGET_K = 0.75 // cluster bubbles never look smaller than at 75 % zoom
export const BUBBLE_SCALES = [1, 2, 4, 8] as const

export type Lod = 'near' | 'far'
export type BubbleScale = (typeof BUBBLE_SCALES)[number]
export type WheelMode = 'zoom' | 'pan'
/**
 * Preferences.wheelMode (D11). 'auto' is deterministic: a plain wheel or two-finger scroll pans, Ctrl / ⌘ + wheel and a
 * trackpad pinch (Chrome sends ctrlKey) zoom, and a line-based mouse wheel (deltaMode 1) zooms.
 */
export type WheelPreference = 'auto' | WheelMode
export interface WheelLike {
  deltaX: number
  deltaY: number
  deltaMode: number
  ctrlKey: boolean
  metaKey: boolean
}
export type WheelAction = { kind: 'zoom'; factor: number } | { kind: 'pan'; dx: number; dy: number }

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))
export const clampK = (k: number): number => clamp(k, MIN_K, MAX_K)
export const isViewport = (v: unknown): v is Viewport => {
  const c = v as Viewport | null
  return !!c && Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.k) && c.k > 0
}

export const screenToMap = (v: Viewport, p: Point): Point => ({ x: (p.x - v.x) / v.k, y: (p.y - v.y) / v.k })
export const mapToScreen = (v: Viewport, p: Point): Point => ({ x: p.x * v.k + v.x, y: p.y * v.k + v.y })
export const panBy = (v: Viewport, dx: number, dy: number): Viewport => ({ x: v.x + dx, y: v.y + dy, k: v.k })

/** Zoom by `factor`, keeping the map point under `anchor` (stage pixels) where it is. */
export function zoomAt(v: Viewport, anchor: Point, factor: number): Viewport {
  const k = clampK(v.k * factor)
  const r = k / v.k
  return { x: anchor.x - (anchor.x - v.x) * r, y: anchor.y - (anchor.y - v.y) * r, k }
}
export const zoomTo = (v: Viewport, anchor: Point, k: number): Viewport => zoomAt(v, anchor, k / v.k)

/** The viewport that shows all of `bounds` inside the padded stage, centred. No content → 100 % around the origin. */
export function fitViewport(
  bounds: Bounds | null,
  stage: Size,
  padding = FIT_PADDING,
  maxK = FIT_MAX_K,
): Viewport {
  const availW = Math.max(40, stage.w - padding.left - padding.right)
  const availH = Math.max(40, stage.h - padding.top - padding.bottom)
  const cx = padding.left + availW / 2,
    cy = padding.top + availH / 2
  if (!bounds) return { x: cx, y: cy, k: 1 }
  const w = Math.max(1, bounds.maxX - bounds.minX),
    h = Math.max(1, bounds.maxY - bounds.minY)
  const k = clamp(Math.min(availW / w, availH / h), MIN_K, maxK)
  return { x: cx - ((bounds.minX + bounds.maxX) / 2) * k, y: cy - ((bounds.minY + bounds.maxY) / 2) * k, k }
}

/** Bounds of a set of boxes, each grown by `pad` map units. */
export function boundsAround(boxes: Iterable<NodeBox>, pad = 0): Bounds | null {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity
  for (const b of boxes) {
    minX = Math.min(minX, b.x - b.w / 2 - pad)
    maxX = Math.max(maxX, b.x + b.w / 2 + pad)
    minY = Math.min(minY, b.y - b.h / 2 - pad)
    maxY = Math.max(maxY, b.y + b.h / 2 + pad)
  }
  return minX === Infinity ? null : { minX, minY, maxX, maxY }
}

/**
 * Frame `bounds` at a zoom between minK and maxK. When they fit at that zoom they are centred; when they do not (the
 * zoom was held up at minK for legibility), the view centres on `focus` (a map point, default the bounds' centre),
 * clamped so the frame never runs past the bounds' top-left edge: you see where the region starts, not its middle.
 */
export function frameViewport(
  bounds: Bounds | null,
  stage: Size,
  o: { minK?: number; maxK?: number; padding?: typeof FIT_PADDING; focus?: Point } = {},
): Viewport {
  const padding = o.padding ?? FIT_PADDING
  const fit = fitViewport(bounds, stage, padding, o.maxK ?? FIT_MAX_K)
  if (!bounds) return fit
  const k = Math.max(fit.k, Math.min(o.minK ?? MIN_K, o.maxK ?? FIT_MAX_K))
  if (k === fit.k) return fit
  const availW = Math.max(40, stage.w - padding.left - padding.right)
  const availH = Math.max(40, stage.h - padding.top - padding.bottom)
  const f = o.focus ?? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 }
  const axis = (lo: number, hi: number, at: number, avail: number, pad: number) => {
    const span = (hi - lo) * k
    if (span <= avail) return pad + avail / 2 - ((lo + hi) / 2) * k // fits on this axis: centre it
    const want = pad + avail / 2 - at * k // centre the focus…
    return Math.min(pad - lo * k, Math.max(pad + avail - hi * k, want)) // …without leaving the bounds
  }
  return {
    x: axis(bounds.minX, bounds.maxX, f.x, availW, padding.left),
    y: axis(bounds.minY, bounds.maxY, f.y, availH, padding.top),
    k,
  }
}

/**
 * The first view of a map with no saved camera: the whole map when it fits at a legible zoom; otherwise `start` (the
 * first root and the two levels under it) framed at LEGIBLE_K or more. "Fit whole map" stays one click away.
 */
export function openViewport(
  all: Bounds | null,
  start: Bounds | null,
  stage: Size,
  focus?: Point,
  padding = FIT_PADDING,
): Viewport {
  const full = fitViewport(all, stage, padding, FIT_MAX_K)
  if (!all || full.k >= LEGIBLE_K || !start) return full
  return frameViewport(start, stage, { minK: LEGIBLE_K, padding, focus })
}

/**
 * How much the 12 px secondary text is enlarged at zoom k so it stays 12 px on screen down to LEGIBLE_K (1 at 100 %
 * and above, at most 1 / LEGIBLE_K). Rounded up to 0.05 so the CSS variable changes a handful of times per zoom.
 */
export function textBoost(k: number): number {
  if (k >= 1) return 1
  return Math.ceil(Math.min(1 / LEGIBLE_K, 1 / k) * 20 - 1e-6) / 20
}

/** Smallest pan that brings `box` fully inside the stage (minus `margin`); the same object when it already is. */
export function ensureVisible(v: Viewport, box: NodeBox, stage: Size, margin = 56): Viewport {
  const left = (box.x - box.w / 2) * v.k + v.x,
    right = (box.x + box.w / 2) * v.k + v.x
  const top = (box.y - box.h / 2) * v.k + v.y,
    bottom = (box.y + box.h / 2) * v.k + v.y
  let dx = 0,
    dy = 0
  if (right - left > stage.w - margin * 2) dx = stage.w / 2 - (left + right) / 2
  else if (left < margin) dx = margin - left
  else if (right > stage.w - margin) dx = stage.w - margin - right
  if (bottom - top > stage.h - margin * 2) dy = stage.h / 2 - (top + bottom) / 2
  else if (top < margin) dy = margin - top
  else if (bottom > stage.h - margin) dy = stage.h - margin - bottom
  return dx === 0 && dy === 0 ? v : panBy(v, dx, dy)
}

/** Keep the map point at the stage centre where it is when the stage is resized (a side panel opens, the window grows). */
export const resizeViewport = (v: Viewport, from: Size, to: Size): Viewport =>
  panBy(v, (to.w - from.w) / 2, (to.h - from.h) / 2)

/**
 * What a wheel event does. Pinch on a trackpad arrives in Chrome as a wheel event with ctrlKey and
 * deltaY = −100 · ln(scale), so exp(−deltaY / 100) follows the fingers exactly. Without a modifier the wheel zooms
 * (`mode: 'zoom'`) or pans (`mode: 'pan'`); wheelModeFor picks the mode from Preferences.wheelMode (D11).
 * A purely horizontal delta (Shift + wheel, sideways swipe) always pans.
 */
export function wheelAction(e: WheelLike, mode: WheelMode): WheelAction {
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1
  const dx = e.deltaX * unit,
    dy = e.deltaY * unit
  if (e.ctrlKey || e.metaKey)
    return { kind: 'zoom', factor: Math.exp(-clamp(dy, -PINCH_MAX_DELTA, PINCH_MAX_DELTA) / 100) }
  if (mode === 'pan' || dy === 0) return { kind: 'pan', dx: -dx, dy: -dy }
  return { kind: 'zoom', factor: Math.exp(-clamp(dy, -WHEEL_MAX_DELTA, WHEEL_MAX_DELTA) * WHEEL_ZOOM_RATE) }
}

/** D11: which way a wheel event goes for a preference. No device guessing: the same event always does the same thing. */
export function wheelModeFor(e: Pick<WheelLike, 'deltaMode'>, pref: WheelPreference): WheelMode {
  if (pref !== 'auto') return pref
  return e.deltaMode === 1 ? 'zoom' : 'pan'
}
/** The action of one wheel event under a preference (Ctrl / ⌘ always zoom, see wheelAction). */
export const resolveWheel = (e: WheelLike, pref: WheelPreference): WheelAction =>
  wheelAction(e, wheelModeFor(e, pref))

/** R5: a press becomes a drag only after more than 4 px of travel (screen pixels, whatever the zoom). */
export const isDrag = (dx: number, dy: number, threshold = DRAG_THRESHOLD_PX): boolean =>
  Math.hypot(dx, dy) > threshold

export const lodFor = (k: number, prev: Lod): Lod =>
  prev === 'near' ? (k < LOD_FAR_BELOW ? 'far' : 'near') : k > LOD_NEAR_ABOVE ? 'near' : 'far'

/** 1, 2, 4 or 8: how much larger than its map size a cluster bubble is drawn, so it stays readable when zoomed out. */
export function bubbleScaleFor(k: number, prev: BubbleScale): BubbleScale {
  const ideal = BUBBLE_TARGET_K / k
  let s: number = prev
  while (s < 8 && ideal > s * 1.6) s *= 2
  while (s > 1 && ideal < s * 0.7) s /= 2
  return s as BubbleScale
}

export const easeOutCubic = (t: number): number => 1 - (1 - clamp(t, 0, 1)) ** 3
/** Tween between two viewports: zoom moves geometrically and x / y follow k, so a zoom about a point keeps that point still. */
export function lerpViewport(a: Viewport, b: Viewport, t: number): Viewport {
  if (t <= 0) return a
  if (t >= 1) return b
  const k = a.k * (b.k / a.k) ** t
  const w = Math.abs(b.k - a.k) < 1e-9 ? t : (k - a.k) / (b.k - a.k)
  return { x: a.x + (b.x - a.x) * w, y: a.y + (b.y - a.y) * w, k }
}

export const zoomPercent = (k: number): string => `${Math.round(k * 100)}%`
