// src/lib/motion.ts — motion tokens (plan 60 §3). Durations in seconds for Motion, eases as cubic-bezier tuples.
// Exits run at about 70 % of enters; nothing bounces; nothing is longer than 500 ms except the link pulse and the
// row settle (colour / opacity only). App.tsx wraps everything in <MotionConfig reducedMotion="user">.

export const DURATION = {
  instant: 0.08,
  fast: 0.12,
  base: 0.18,
  moderate: 0.24,
  slow: 0.32,
  reveal: 0.45,
} as const
export type DurationName = keyof typeof DURATION

export const EASE = {
  out: [0.22, 1, 0.36, 1],
  inOut: [0.65, 0, 0.35, 1],
  in: [0.4, 0, 1, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>
export type EaseTuple = (typeof EASE)[keyof typeof EASE]

export const SPRING = { type: 'spring', bounce: 0, duration: 0.35 } as const

export const enter = (d: DurationName = 'base') => ({ duration: DURATION[d], ease: EASE.out })
export const exit = (d: DurationName = 'fast') => ({ duration: DURATION[d], ease: EASE.in })

export const fadeUp = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: 4 },
} as const

/** Entrance for the i-th item of a short, non-virtual list (≤ 12 items). The stagger caps at the 8th item. */
export const listItem = (i: number) => ({
  ...fadeUp,
  transition: { ...enter('moderate'), delay: Math.min(Math.max(i, 0), 8) * 0.03 },
})

/** True when the user asked the OS to reduce motion. False outside a browser. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Cubic-bezier easing function for a tuple like EASE.out (Newton–Raphson on x, as browsers do). */
export function cubicBezier([x1, y1, x2, y2]: readonly [number, number, number, number]): (
  t: number,
) => number {
  const cx = 3 * x1,
    bx = 3 * (x2 - x1) - cx,
    ax = 1 - cx - bx
  const cy = 3 * y1,
    by = 3 * (y2 - y1) - cy,
    ay = 1 - cy - by
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let t = x
    for (let i = 0; i < 8; i++) {
      const err = sampleX(t) - x
      if (Math.abs(err) < 1e-6) break
      const d = slopeX(t)
      if (Math.abs(d) < 1e-6) break
      t -= err / d
    }
    // Bisection fallback keeps the result monotonic for steep curves.
    let lo = 0,
      hi = 1
    for (let i = 0; i < 20 && Math.abs(sampleX(t) - x) > 1e-5; i++) {
      if (sampleX(t) < x) lo = t
      else hi = t
      t = (lo + hi) / 2
    }
    return sampleY(t)
  }
}

/**
 * Animates a number from `from` to `to` over `ms` on requestAnimationFrame and calls `onFrame` with each value.
 * Returns a cancel function. Under prefers-reduced-motion (or ms <= 0) it jumps to `to` at once.
 * Used for imperative animations that must not re-render React per frame (map camera, zoom buttons).
 */
export function tween(
  from: number,
  to: number,
  ms: number,
  onFrame: (v: number) => void,
  ease: readonly [number, number, number, number] = EASE.out,
): () => void {
  if (ms <= 0 || prefersReducedMotion() || typeof requestAnimationFrame !== 'function') {
    onFrame(to)
    return () => {}
  }
  const curve = cubicBezier(ease)
  let start: number | null = null
  let handle = 0
  let cancelled = false
  const step = (now: number) => {
    if (cancelled) return
    if (start === null) start = now
    const p = Math.min(1, (now - start) / ms)
    onFrame(from + (to - from) * curve(p))
    if (p < 1) handle = requestAnimationFrame(step)
  }
  handle = requestAnimationFrame(step)
  return () => {
    cancelled = true
    cancelAnimationFrame(handle)
  }
}
