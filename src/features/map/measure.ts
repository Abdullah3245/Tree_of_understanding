// src/features/map/measure.ts — text widths for node, bubble and pill sizes. One offscreen canvas, a cache per font.
// Titles use NODE_TITLE_FONT (D8: 15 px bold Cantarell) and are re-measured once, after the web font has loaded.
import { useSyncExternalStore } from 'react'
import { NODE_META_FONT, NODE_TITLE_FONT } from '@/components/ui/concept-node'

export const PILL_FONT = NODE_META_FONT // 12 px regular
export const BUBBLE_FONT = '700 15px Cantarell'

export interface TextMeasurer {
  (text: string): number
  clear(): void
}

let canvasContext: CanvasRenderingContext2D | null | undefined

function context(): CanvasRenderingContext2D | null {
  if (canvasContext !== undefined) return canvasContext
  canvasContext = null
  try {
    // jsdom has no canvas: getContext is missing or returns null (and may log). Probe safely once.
    if (typeof document !== 'undefined' && !/jsdom/i.test(navigator.userAgent)) {
      canvasContext = document.createElement('canvas').getContext('2d')
    }
  } catch {
    canvasContext = null
  }
  return canvasContext
}

const pxOf = (font: string): number => Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 14)

/** Width of `text` in `font` (CSS font shorthand). Without a canvas: length × size × 0.56. */
export function createTextMeasurer(font: string): TextMeasurer {
  const cache = new Map<string, number>()
  const px = pxOf(font)
  const measure = ((text: string) => {
    const hit = cache.get(text)
    if (hit !== undefined) return hit
    const ctx = context()
    let w: number
    if (ctx) {
      ctx.font = font
      w = ctx.measureText(text).width
    } else {
      w = text.length * px * 0.56
    }
    cache.set(text, w)
    return w
  }) as TextMeasurer
  measure.clear = () => cache.clear()
  return measure
}

export const measure = {
  title: createTextMeasurer(NODE_TITLE_FONT),
  label: createTextMeasurer(PILL_FONT),
  bubble: createTextMeasurer(BUBBLE_FONT),
}

let epoch = 0
let pending: Promise<void> | null = null
const listeners = new Set<(n: number) => void>()

function waitForFonts(): Promise<void> {
  pending ??= (async () => {
    const fonts = typeof document !== 'undefined' ? document.fonts : undefined
    if (!fonts || typeof fonts.load !== 'function') return
    try {
      await fonts.ready
      await Promise.all([fonts.load(NODE_TITLE_FONT), fonts.load(PILL_FONT), fonts.load(BUBBLE_FONT)])
    } catch {
      return
    }
    measure.title.clear()
    measure.label.clear()
    measure.bubble.clear()
    epoch++
    listeners.forEach((fn) => fn(epoch))
  })()
  return pending
}

/** Bumps once when Cantarell has loaded (one re-layout with the real metrics, then never again). */
export function useFontEpoch(): number {
  return useSyncExternalStore(subscribeFonts, readEpoch, readEpoch)
}
const readEpoch = () => epoch
function subscribeFonts(onChange: () => void): () => void {
  listeners.add(onChange)
  void waitForFonts()
  return () => {
    listeners.delete(onChange)
  }
}
