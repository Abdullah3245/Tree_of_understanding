// src/lib/perf/metrics.ts — named timers for the timed requirements (R3, R6, R8, R9, R10).
// Framework-free: no React, no store, no DOM beyond `performance`. Safe in the page, in a worker and under jsdom.
// Every sample is also written as a User Timing measure `tou:<name>`, so Chrome's Performance panel shows it in the
// "Timings" track and a Playwright test can read it with performance.getEntriesByName('tou:<name>').

export const METRICS = {
  scan: { label: 'List the folder', requirement: 'R3', budgetMs: 2000 },
  'index:first': { label: 'First index of the folder', requirement: 'R8', budgetMs: 10_000 },
  boot: { label: 'Load the cached workspace', requirement: 'R8', budgetMs: 1000 },
  reopen: { label: 'Reopen the app (navigation to first paint)', requirement: 'R8', budgetMs: 1000 },
  'search:query': { label: 'Search results for one query', requirement: 'R9', budgetMs: 100 },
  'focus:update': { label: 'Focus highlight update', requirement: 'R6', budgetMs: 100 },
  'suggest:file': { label: 'Concept suggestion for one file', requirement: 'R10', budgetMs: 1000 },
} as const
export type MetricName = keyof typeof METRICS
export const METRIC_NAMES = Object.keys(METRICS) as MetricName[]
/** R5 / R8: panning and zooming must stay above this. */
export const FPS_BUDGET = 50
export const SAMPLE_LIMIT = 200

export interface MetricStats {
  name: MetricName
  count: number // samples kept (at most SAMPLE_LIMIT)
  last: number // ms
  min: number
  median: number
  p95: number
  max: number
  lastDetail: string // free text given with the last sample: '500 files', the query, …
  lastAt: number // Date.now() of the last sample
  ok: boolean // last < budget
}
export type MetricsSnapshot = Readonly<Partial<Record<MetricName, MetricStats>>>

const samples = new Map<MetricName, number[]>()
const listeners = new Set<() => void>()
let snapshot: MetricsSnapshot = {}

const round = (ms: number) => Math.round(ms * 10) / 10
const now = () => performance.now()

/** True when `ms` meets the requirement (strictly under the budget, as the requirements are worded). */
export function withinBudget(name: MetricName, ms: number): boolean {
  return ms < METRICS[name].budgetMs
}

/** Adds one sample. `emit: false` skips the User Timing measure (use it when a measure of that name already exists). */
export function record(name: MetricName, ms: number, detail = '', emit = true): void {
  if (!Number.isFinite(ms) || ms < 0) return
  const list = samples.get(name) ?? []
  list.push(ms)
  if (list.length > SAMPLE_LIMIT) list.shift()
  samples.set(name, list)
  const sorted = [...list].sort((a, b) => a - b)
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0
  snapshot = {
    ...snapshot,
    [name]: {
      name,
      count: list.length,
      last: round(ms),
      min: round(sorted[0] ?? 0),
      median: round(at(0.5)),
      p95: round(at(0.95)),
      max: round(sorted[sorted.length - 1] ?? 0),
      lastDetail: detail,
      lastAt: Date.now(),
      ok: withinBudget(name, ms),
    },
  }
  if (emit) {
    try {
      const end = now()
      performance.measure(`tou:${name}`, { start: Math.max(0, end - ms), duration: ms, detail })
    } catch {
      /* User Timing is optional (old engines, some test environments) */
    }
  }
  for (const listener of listeners) listener()
}

/** const end = startTimer('index:first'); …; const ms = end('500 files') */
export function startTimer(name: MetricName): (detail?: string) => number {
  const started = now()
  let done = false
  return (detail = '') => {
    const ms = now() - started
    if (!done) record(name, ms, detail)
    done = true
    return ms
  }
}

export function time<T>(name: MetricName, fn: () => T, detail = ''): T {
  const end = startTimer(name)
  try {
    return fn()
  } finally {
    end(detail)
  }
}

export async function timeAsync<T>(name: MetricName, fn: () => Promise<T>, detail = ''): Promise<T> {
  const end = startTimer(name)
  try {
    return await fn()
  } finally {
    end(detail)
  }
}

/** Resolves with performance.now() once the browser has produced the next frame (rAF, then a task after it). */
export function nextPaint(): Promise<number> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'function') {
      setTimeout(() => resolve(now()), 16)
      return
    }
    requestAnimationFrame(() => {
      if (typeof MessageChannel !== 'function') {
        setTimeout(() => resolve(now()), 0)
        return
      }
      const channel = new MessageChannel()
      channel.port1.onmessage = () => {
        channel.port1.close()
        resolve(now())
      }
      channel.port2.postMessage(0)
    })
  })
}

/**
 * Interaction → pixels. Call it in the event handler that changes what is highlighted or listed:
 *   void timeToNextPaint('focus:update', event.timeStamp)
 * `startedAt` is a performance.now() value; event.timeStamp is one, so input delay is included.
 */
export async function timeToNextPaint(name: MetricName, startedAt = now(), detail = ''): Promise<number> {
  const ms = (await nextPaint()) - startedAt
  record(name, ms, detail)
  return ms
}

export function getStats(name: MetricName): MetricStats | undefined {
  return snapshot[name]
}
/** useSyncExternalStore(subscribeMetrics, getMetricsSnapshot): the object changes identity only when a sample arrives. */
export function getMetricsSnapshot(): MetricsSnapshot {
  return snapshot
}
export function subscribeMetrics(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export function clearMetrics(name?: MetricName): void {
  if (name) {
    samples.delete(name)
    const { [name]: _removed, ...rest } = snapshot
    snapshot = rest
  } else {
    samples.clear()
    snapshot = {}
  }
  for (const listener of listeners) listener()
}
