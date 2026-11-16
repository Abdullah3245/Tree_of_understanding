// src/features/lab/labStore.ts — the Lab's results, in memory only (never persisted, never sent). Kept in a store so a
// trip to the map and back does not throw away the last run.
import { create } from 'zustand'
import type { CheckId, CheckResult } from '@/features/lab/checks'
import type { FpsReport } from '@/lib/perf'

export type CardStatus = 'idle' | 'running' | CheckResult['status']

interface LabState {
  results: Partial<Record<CheckId, CheckResult>>
  running: Partial<Record<CheckId, true>>
  runningAll: boolean
  fps: FpsReport | null
  setRunning(id: CheckId, on: boolean): void
  setResult(result: CheckResult): void
  setRunningAll(on: boolean): void
  setFps(report: FpsReport | null): void
  clear(): void
}

export const useLabStore = create<LabState>()((set) => ({
  results: {},
  running: {},
  runningAll: false,
  fps: null,
  setRunning: (id, on) =>
    set((s) => {
      const running = { ...s.running }
      if (on) running[id] = true
      else delete running[id]
      return { running }
    }),
  setResult: (result) => set((s) => ({ results: { ...s.results, [result.id]: result } })),
  setRunningAll: (runningAll) => set({ runningAll }),
  setFps: (fps) => set({ fps }),
  clear: () => set({ results: {}, running: {}, runningAll: false, fps: null }),
}))

export function statusOf(id: CheckId, state: Pick<LabState, 'results' | 'running'>): CardStatus {
  if (state.running[id]) return 'running'
  return state.results[id]?.status ?? 'idle'
}
