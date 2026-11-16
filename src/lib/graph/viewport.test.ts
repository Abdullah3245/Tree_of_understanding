import { NODE_H, NODE_R, type NodeBox } from '@/lib/graph/geometry'
import {
  LEGIBLE_K,
  boundsAround,
  frameViewport,
  openViewport,
  textBoost,
  FIT_PADDING,
  MAX_K,
  MIN_K,
  bubbleScaleFor,
  clampK,
  resolveWheel,
  wheelModeFor,
  ensureVisible,
  fitViewport,
  isDrag,
  isViewport,
  lerpViewport,
  lodFor,
  mapToScreen,
  panBy,
  resizeViewport,
  screenToMap,
  wheelAction,
  zoomAt,
  zoomPercent,
} from '@/lib/graph/viewport'

const wheel = (deltaY: number, more: Partial<Parameters<typeof wheelAction>[0]> = {}) => ({
  deltaX: 0,
  deltaY,
  deltaMode: 0,
  ctrlKey: false,
  metaKey: false,
  ...more,
})

describe('viewport maths', () => {
  const v = { x: 120, y: -40, k: 0.8 }
  it('screen ↔ map are inverse', () => {
    const p = { x: 333, y: 217 }
    const back = mapToScreen(v, screenToMap(v, p))
    expect(back.x).toBeCloseTo(p.x, 9)
    expect(back.y).toBeCloseTo(p.y, 9)
  })
  it('zooming about the pointer keeps the map point under the pointer', () => {
    const pointer = { x: 410, y: 265 }
    const before = screenToMap(v, pointer)
    for (const factor of [1.2, 0.5, 3, 0.01, 100]) {
      const next = zoomAt(v, pointer, factor)
      const after = screenToMap(next, pointer)
      expect(after.x).toBeCloseTo(before.x, 6)
      expect(after.y).toBeCloseTo(before.y, 6)
      expect(next.k).toBeGreaterThanOrEqual(MIN_K)
      expect(next.k).toBeLessThanOrEqual(MAX_K)
    }
    expect(clampK(99)).toBe(MAX_K)
    expect(clampK(0)).toBe(MIN_K)
  })
  it('fit centres the content inside the padded stage and never enlarges beyond 100 %', () => {
    const stage = { w: 636, h: 697 }
    const big = fitViewport({ minX: 0, minY: 0, maxX: 3000, maxY: 2000 }, stage)
    const availW = stage.w - FIT_PADDING.left - FIT_PADDING.right
    expect(big.k).toBeCloseTo(availW / 3000, 6)
    const topLeft = mapToScreen(big, { x: 0, y: 0 }),
      bottomRight = mapToScreen(big, { x: 3000, y: 2000 })
    expect(topLeft.x).toBeCloseTo(FIT_PADDING.left, 4)
    expect(bottomRight.x).toBeCloseTo(stage.w - FIT_PADDING.right, 4)
    expect(topLeft.y).toBeGreaterThanOrEqual(FIT_PADDING.top)
    expect(bottomRight.y).toBeLessThanOrEqual(stage.h - FIT_PADDING.bottom)
    const small = fitViewport({ minX: 100, minY: 100, maxX: 300, maxY: 200 }, stage)
    expect(small.k).toBe(1)
    expect(fitViewport(null, stage).k).toBe(1)
    expect(fitViewport({ minX: 0, minY: 0, maxX: 1e6, maxY: 1e6 }, stage).k).toBe(MIN_K)
  })
  it('ensureVisible pans only as far as needed', () => {
    const stage = { w: 600, h: 400 }
    const inside: NodeBox = { id: 'a', x: 300, y: 200, w: 140, h: NODE_H, r: NODE_R }
    const at = { x: 0, y: 0, k: 1 }
    expect(ensureVisible(at, inside, stage)).toBe(at)
    const right = ensureVisible(at, { ...inside, x: 900 }, stage)
    expect(right.x).toBe(600 - 56 - 970)
    expect(right.y).toBe(0)
    const above = ensureVisible(at, { ...inside, y: -100 }, stage)
    expect(above.y).toBe(56 + 128)
  })
  it('resizing the stage keeps the centre of the view', () => {
    const from = { w: 600, h: 400 },
      to = { w: 900, h: 500 }
    const centreBefore = screenToMap(v, { x: 300, y: 200 })
    const centreAfter = screenToMap(resizeViewport(v, from, to), { x: 450, y: 250 })
    expect(centreAfter.x).toBeCloseTo(centreBefore.x, 6)
    expect(centreAfter.y).toBeCloseTo(centreBefore.y, 6)
  })
  it('a tween of a zoom about a point keeps that point still at every step', () => {
    const anchor = { x: 200, y: 150 }
    const target = zoomAt(v, anchor, 2)
    const fixed = screenToMap(v, anchor)
    for (const t of [0.1, 0.35, 0.6, 0.9]) {
      const mid = lerpViewport(v, target, t)
      expect(screenToMap(mid, anchor).x).toBeCloseTo(fixed.x, 6)
      expect(screenToMap(mid, anchor).y).toBeCloseTo(fixed.y, 6)
      expect(mid.k).toBeGreaterThan(v.k)
      expect(mid.k).toBeLessThan(target.k)
    }
    expect(lerpViewport(v, panBy(v, 100, 0), 0.5).x).toBe(v.x + 50)
    expect(lerpViewport(v, target, 1)).toBe(target)
  })
  it('validates stored viewports and formats the zoom label', () => {
    expect(isViewport({ x: 0, y: 0, k: 1 })).toBe(true)
    expect(isViewport({ x: 0, y: NaN, k: 1 })).toBe(false)
    expect(isViewport({ x: 0, y: 0, k: 0 })).toBe(false)
    expect(isViewport(undefined)).toBe(false)
    expect(zoomPercent(0.847)).toBe('85%')
  })
})

describe('wheelAction', () => {
  it('a mouse-wheel notch zooms by 20 %, away from the user = in', () => {
    const out = wheelAction(wheel(100), 'zoom')
    const inn = wheelAction(wheel(-100), 'zoom')
    expect(out).toEqual({ kind: 'zoom', factor: Math.exp(-0.18) })
    expect(inn.kind === 'zoom' && inn.factor).toBeCloseTo(1.197, 3)
    const huge = wheelAction(wheel(5000), 'zoom')
    expect(huge.kind === 'zoom' && huge.factor).toBeCloseTo(Math.exp(-240 * 0.0018), 6)
  })
  it('a trackpad pinch (ctrlKey wheel) follows the fingers: exp(−deltaY / 100)', () => {
    const pinch = wheelAction(wheel(-6.9, { ctrlKey: true }), 'zoom')
    expect(pinch.kind === 'zoom' && pinch.factor).toBeCloseTo(Math.exp(0.069), 9)
    const capped = wheelAction(wheel(-100, { ctrlKey: true }), 'pan') // Ctrl + mouse wheel, also in pan mode
    expect(capped.kind === 'zoom' && capped.factor).toBeCloseTo(Math.exp(0.3), 9)
    expect(wheelAction(wheel(3, { metaKey: true }), 'pan').kind).toBe('zoom')
  })
  it('pans in pan mode, and for sideways deltas in zoom mode', () => {
    expect(wheelAction(wheel(12, { deltaX: 5 }), 'pan')).toEqual({ kind: 'pan', dx: -5, dy: -12 })
    expect(wheelAction(wheel(0, { deltaX: 100 }), 'zoom')).toEqual({ kind: 'pan', dx: -100, dy: -0 })
  })
  it('line-mode deltas are converted to pixels', () => {
    const lines = wheelAction(wheel(3, { deltaMode: 1 }), 'zoom')
    expect(lines.kind === 'zoom' && lines.factor).toBeCloseTo(Math.exp(-48 * 0.0018), 9)
  })
})

describe('wheel preference (D11, deterministic)', () => {
  it('auto: a plain wheel or two-finger scroll pans, a line-based wheel zooms', () => {
    expect(wheelModeFor(wheel(100), 'auto')).toBe('pan')
    expect(wheelModeFor(wheel(4.000244140625), 'auto')).toBe('pan')
    expect(wheelModeFor(wheel(3, { deltaMode: 1 }), 'auto')).toBe('zoom')
    expect(resolveWheel(wheel(100), 'auto')).toEqual({ kind: 'pan', dx: -0, dy: -100 })
    expect(resolveWheel(wheel(3, { deltaMode: 1 }), 'auto').kind).toBe('zoom')
  })
  it('auto: Ctrl / ⌘ + wheel and a pinch always zoom', () => {
    expect(resolveWheel(wheel(-6.9, { ctrlKey: true }), 'auto').kind).toBe('zoom')
    expect(resolveWheel(wheel(100, { metaKey: true }), 'auto').kind).toBe('zoom')
    expect(resolveWheel(wheel(-6.9, { ctrlKey: true }), 'pan').kind).toBe('zoom')
  })
  it('the same event always gives the same answer (no device guessing)', () => {
    const e = wheel(120)
    expect(resolveWheel(e, 'auto')).toEqual(resolveWheel(e, 'auto'))
    expect(resolveWheel(wheel(2), 'auto')).toEqual({ kind: 'pan', dx: -0, dy: -2 })
  })
  it('explicit preferences win', () => {
    expect(wheelModeFor(wheel(2), 'zoom')).toBe('zoom')
    expect(wheelModeFor(wheel(3, { deltaMode: 1 }), 'pan')).toBe('pan')
    expect(resolveWheel(wheel(100), 'zoom').kind).toBe('zoom')
  })
})

describe('click versus drag (R5)', () => {
  it('up to 4 px of travel is a click, more is a drag', () => {
    expect(isDrag(0, 0)).toBe(false)
    expect(isDrag(4, 0)).toBe(false)
    expect(isDrag(0, -4)).toBe(false)
    expect(isDrag(2.8, 2.8)).toBe(false) // 3.96 px
    expect(isDrag(3, 3)).toBe(true) // 4.24 px
    expect(isDrag(4.01, 0)).toBe(true)
    expect(isDrag(-5, 0)).toBe(true)
  })
})

describe('level of detail', () => {
  it('switches with hysteresis around 40 %', () => {
    expect(lodFor(0.5, 'near')).toBe('near')
    expect(lodFor(0.39, 'near')).toBe('near')
    expect(lodFor(0.37, 'near')).toBe('far')
    expect(lodFor(0.41, 'far')).toBe('far')
    expect(lodFor(0.43, 'far')).toBe('near')
  })
  it('cluster bubbles grow in steps as the map shrinks', () => {
    expect(bubbleScaleFor(1, 1)).toBe(1)
    expect(bubbleScaleFor(0.5, 1)).toBe(1)
    expect(bubbleScaleFor(0.4, 1)).toBe(2)
    expect(bubbleScaleFor(0.2, 1)).toBe(4)
    expect(bubbleScaleFor(0.092, 1)).toBe(8)
    expect(bubbleScaleFor(0.05, 1)).toBe(8)
    expect(bubbleScaleFor(0.5, 8)).toBe(2)
    expect(bubbleScaleFor(1, 8)).toBe(1)
    expect(bubbleScaleFor(0.45, 2)).toBe(2) // inside the hysteresis band
  })
})

describe('legible framing', () => {
  const stage = { w: 900, h: 640 }
  it('textBoost keeps 12 px text at 12 px on screen down to LEGIBLE_K', () => {
    expect(textBoost(1.4)).toBe(1)
    expect(textBoost(1)).toBe(1)
    for (const k of [0.95, 0.9, 0.83, 0.8]) expect(12 * k * textBoost(k)).toBeGreaterThanOrEqual(12 - 1e-9)
    expect(textBoost(0.3)).toBe(1 / LEGIBLE_K)
  })
  it('openViewport fits a small map and frames the start of a large one at a readable zoom', () => {
    const small = { minX: 0, minY: 0, maxX: 600, maxY: 400 }
    expect(openViewport(small, null, stage)).toEqual(fitViewport(small, stage))
    const huge = { minX: 0, minY: 0, maxX: 8000, maxY: 6000 }
    const start = { minX: 3800, minY: 0, maxX: 4400, maxY: 900 }
    const v = openViewport(huge, start, stage, { x: 4100, y: 28 })
    expect(v.k).toBeGreaterThanOrEqual(LEGIBLE_K)
    // The root sits horizontally centred and the start's top edge is at the top padding, not cut off.
    expect(mapToScreen(v, { x: 4100, y: 0 }).x).toBeCloseTo(FIT_PADDING.left + (900 - 80) / 2, 0)
    expect(mapToScreen(v, { x: 0, y: 0 }).y).toBeCloseTo(FIT_PADDING.top, 0)
  })
  it('frameViewport never zooms past maxK and centres what fits', () => {
    const b = { minX: 0, minY: 0, maxX: 100, maxY: 100 }
    const v = frameViewport(b, stage, { minK: LEGIBLE_K })
    expect(v.k).toBe(1)
    const c = mapToScreen(v, { x: 50, y: 50 })
    expect(c.x).toBeCloseTo(FIT_PADDING.left + (900 - 80) / 2, 0)
  })
  it('boundsAround grows every box', () => {
    expect(boundsAround([{ id: 'a', x: 0, y: 0, w: 100, h: 50, r: 8 }], 10)).toEqual({
      minX: -60,
      minY: -35,
      maxX: 60,
      maxY: 35,
    })
    expect(boundsAround([])).toBeNull()
  })
})
