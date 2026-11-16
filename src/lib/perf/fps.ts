// src/lib/perf/fps.ts — frame-rate measurement for R5 / R8 (pan and zoom above 50 fps), shared by the map (per
// gesture), the /lab page, the FPS badge and the e2e probes. requestAnimationFrame only.
// fps = frames ÷ elapsed time; a "slow" frame is one longer than 20 ms (below 50 fps). The arithmetic matches
// e2e/support/probes.ts so the in-app numbers and the Playwright probe agree.
// D3: one superset file — the map kit's `createFrameMeter` / `FrameStats` and the testing kit's `createFpsMeter` /
// `measureFps` / `FpsReport` live together; `FpsReport` is an alias of `FrameStats`.

export interface FrameStats {
  frames: number
  ms: number // elapsed time, one decimal
  seconds: number // the same elapsed time in seconds, one decimal
  fps: number // frames / seconds, one decimal
  p95FrameMs: number
  worstFrameMs: number
  slowFrames: number // frames longer than SLOW_FRAME_MS
}
export type FpsReport = FrameStats

/** A frame longer than this is below 50 fps. */
export const SLOW_FRAME_MS = 20
export const EMPTY_FRAME_STATS: FrameStats = Object.freeze({
  frames: 0,
  ms: 0,
  seconds: 0,
  fps: 0,
  p95FrameMs: 0,
  worstFrameMs: 0,
  slowFrames: 0,
})

const round1 = (n: number) => Math.round(n * 10) / 10

/** Pure: frame durations (ms between consecutive requestAnimationFrame callbacks) → statistics. */
export function summarizeFrames(deltas: readonly number[]): FrameStats {
  if (deltas.length === 0) return EMPTY_FRAME_STATS
  const sorted = [...deltas].sort((a, b) => a - b)
  const total = sorted.reduce((sum, d) => sum + d, 0)
  return {
    frames: sorted.length,
    ms: round1(total),
    seconds: round1(total / 1000),
    fps: total > 0 ? round1((sorted.length * 1000) / total) : 0,
    p95FrameMs: round1(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] ?? 0),
    worstFrameMs: round1(sorted[sorted.length - 1] ?? 0),
    slowFrames: sorted.filter((d) => d > SLOW_FRAME_MS).length,
  }
}

// ── Per-gesture meter (map kit) ────────────────────────────────────────────────────────────────────────────

export interface FrameMeter {
  readonly running: boolean
  start(): void
  /** Stops and returns the statistics since start(). */
  stop(): FrameStats
}
/** Counts animation frames between start() and stop(). One meter can be reused. */
export function createFrameMeter(
  raf: (cb: FrameRequestCallback) => number = (cb) => requestAnimationFrame(cb),
  caf: (handle: number) => void = (handle) => cancelAnimationFrame(handle),
): FrameMeter {
  let handle = 0,
    last = 0,
    running = false,
    deltas: number[] = []
  const tick: FrameRequestCallback = (t) => {
    if (last) deltas.push(t - last)
    last = t
    handle = raf(tick)
  }
  return {
    get running() {
      return running
    },
    start() {
      if (running) return
      running = true
      deltas = []
      last = 0
      handle = raf(tick)
    },
    stop() {
      if (!running) return EMPTY_FRAME_STATS
      running = false
      caf(handle)
      return summarizeFrames(deltas)
    },
  }
}

// ── Rolling meter with a readable window (testing kit: badge, Lab) ─────────────────────────────────────────

export interface FpsMeter {
  start(): void
  /** Stops and returns the report for everything since start(). */
  stop(): FpsReport
  /** Report for the last `windowMs` (default: everything so far) without stopping. */
  read(windowMs?: number): FpsReport
  readonly running: boolean
}
export interface FpsClock {
  request(callback: (time: number) => void): number
  cancel(handle: number): void
}
const browserClock: FpsClock = {
  request: (callback) => requestAnimationFrame(callback),
  cancel: (handle) => cancelAnimationFrame(handle),
}
const KEEP_MS = 12_000 // frames older than this are dropped while the meter runs

export function createFpsMeter(clock: FpsClock = browserClock): FpsMeter {
  let handle = 0
  let running = false
  let last: number | null = null
  let frames: Array<{ at: number; ms: number }> = []
  const tick = (time: number) => {
    if (!running) return
    if (last !== null) frames.push({ at: time, ms: time - last })
    last = time
    // drop frames older than KEEP_MS in one splice (oldest first), not a full copy of the list every frame
    let stale = 0
    while (stale < frames.length && time - frames[stale]!.at > KEEP_MS) stale++
    if (stale > 0) frames.splice(0, stale)
    handle = clock.request(tick)
  }
  const read = (windowMs?: number): FpsReport => {
    const newest = frames[frames.length - 1]?.at ?? 0
    const kept = windowMs === undefined ? frames : frames.filter((f) => newest - f.at < windowMs)
    return summarizeFrames(kept.map((f) => f.ms))
  }
  return {
    start() {
      if (running) return
      running = true
      last = null
      frames = []
      handle = clock.request(tick)
    },
    stop() {
      running = false
      clock.cancel(handle)
      return read()
    },
    read,
    get running() {
      return running
    },
  }
}

/** Measures for `durationMs` and resolves with the report (the Lab's "Measure 5 s" button). */
export function measureFps(durationMs: number, clock: FpsClock = browserClock): Promise<FpsReport> {
  const meter = createFpsMeter(clock)
  meter.start()
  return new Promise((resolve) => setTimeout(() => resolve(meter.stop()), durationMs))
}
