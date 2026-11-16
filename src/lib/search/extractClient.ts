// src/lib/search/extractClient.ts — a small pool of extract workers (plan 40 §2.3). Workers start lazily on the first
// job, so importing this module in Vitest (jsdom has no Worker) is safe. Tests inject a fake `Extractor` instead.
import type { ExtractKind } from '@/lib/search/extractText'
import { isExtractResponse, type ExtractFailure, type ExtractResponse } from '@/lib/search/protocol'

export const EXTRACT_POOL_SIZE: number = Math.min(
  3,
  Math.max(1, ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4) - 2),
)
export const EXTRACT_TIMEOUT_MS = 20_000

export type ExtractOutcome =
  | { ok: true; text: string; pages: number; truncated: boolean; ms: number }
  | { ok: false; reason: ExtractFailure; ms: number }
export interface Extractor {
  extract(kind: ExtractKind, data: ArrayBuffer, signal?: AbortSignal): Promise<ExtractOutcome>
  dispose(): void
}

interface Job {
  id: number
  kind: ExtractKind
  data: ArrayBuffer
  signal?: AbortSignal
  started: number
  resolve(outcome: ExtractOutcome): void
}
interface Slot {
  worker: Worker | null
  job: Job | null
  timer: ReturnType<typeof setTimeout> | undefined
}

const aborted = (job: Job): ExtractOutcome => ({
  ok: false,
  reason: 'unknown',
  ms: performance.now() - job.started,
})

export function createExtractorPool(size: number = EXTRACT_POOL_SIZE): Extractor {
  const slots: Slot[] = Array.from({ length: Math.max(1, size) }, () => ({
    worker: null,
    job: null,
    timer: undefined,
  }))
  const waiting: Job[] = []
  let nextId = 1
  let disposed = false

  function settle(slot: Slot, outcome: ExtractOutcome): void {
    const job = slot.job
    clearTimeout(slot.timer)
    slot.job = null
    slot.timer = undefined
    job?.resolve(outcome)
    pump()
  }
  /** Throws a worker away (timeout, crash) and lets a fresh one take the next job. */
  function replace(slot: Slot): void {
    slot.worker?.terminate()
    slot.worker = null
  }
  function workerOf(slot: Slot): Worker {
    if (slot.worker) return slot.worker
    // Exactly this form, inline, or Vite will not bundle the worker as a module chunk.
    const worker = new Worker(new URL('./extract.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('message', (event: MessageEvent<unknown>) => {
      const res = event.data
      if (!isExtractResponse(res) || !slot.job || res.id !== slot.job.id) return
      settle(slot, toOutcome(res))
    })
    worker.addEventListener('error', (event) => {
      event.preventDefault()
      const job = slot.job
      replace(slot)
      if (job) settle(slot, { ok: false, reason: 'unknown', ms: performance.now() - job.started })
    })
    slot.worker = worker
    return worker
  }
  function start(slot: Slot, job: Job): void {
    if (job.signal?.aborted) return job.resolve(aborted(job))
    slot.job = job
    job.started = performance.now()
    slot.timer = setTimeout(() => {
      replace(slot)
      settle(slot, { ok: false, reason: 'timeout', ms: performance.now() - job.started })
    }, EXTRACT_TIMEOUT_MS)
    workerOf(slot).postMessage({ type: 'extract', id: job.id, kind: job.kind, data: job.data }, [job.data])
  }
  function pump(): void {
    if (disposed) return
    for (const slot of slots) {
      if (slot.job) continue
      let job = waiting.shift()
      while (job?.signal?.aborted) {
        job.resolve(aborted(job))
        job = waiting.shift()
      }
      if (!job) return
      start(slot, job)
    }
  }

  return {
    extract(kind, data, signal) {
      return new Promise<ExtractOutcome>((resolve) => {
        const job: Job = { id: nextId++, kind, data, signal, started: performance.now(), resolve }
        if (disposed) return resolve(aborted(job))
        waiting.push(job)
        pump()
      })
    },
    dispose() {
      disposed = true
      for (const slot of slots) {
        const job = slot.job
        clearTimeout(slot.timer)
        replace(slot)
        slot.job = null
        if (job) job.resolve(aborted(job))
      }
      for (const job of waiting.splice(0)) job.resolve(aborted(job))
    },
  }
}

function toOutcome(res: ExtractResponse): ExtractOutcome {
  return res.type === 'extracted'
    ? { ok: true, text: res.text, pages: res.pages, truncated: res.truncated, ms: res.ms }
    : { ok: false, reason: res.reason, ms: res.ms }
}
