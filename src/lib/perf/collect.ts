// src/lib/perf/collect.ts — feeds the metrics that need no cooperation from a feature: boot, reopen and scan.
// Started once by <PerfProbe /> after the first commit.
import { nextPaint, record } from '@/lib/perf/metrics'
import { isFpsBadgeEnabled, showFpsBadge, syncFpsBadgeWithUrl } from '@/lib/perf/overlay'
import { useAppStore } from '@/lib/store'

type ScanSource = Pick<typeof useAppStore, 'getState' | 'subscribe'>
let started = false

/** Idempotent (StrictMode runs effects twice in dev). */
export function startPerfCollection(store: ScanSource = useAppStore): void {
  if (started) return
  started = true

  // boot = the measure written by startWorkspace() (IndexedDB → store), R8
  const boot = performance.getEntriesByName('tou:boot')[0]
  if (boot) record('boot', boot.duration, '', false)

  // reopen = navigation start → first frame that shows the hydrated workspace, R8
  void nextPaint().then((paintedAt) => {
    const navigation = performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined
    const cached = store.getState().scan.fromCache ? ' · from cache' : ''
    record('reopen', paintedAt, `${navigation?.type ?? 'navigate'}${cached}`)
    document.documentElement.dataset.appReady = 'true'
  })

  // scan = every fresh listing of the workspace (not the cached one shown at boot), R3. A listing is recorded once,
  // when it is first seen as fresh: opening a folder hydrates the store with the listing (marked from cache) and then
  // stores the same listing again as fresh, so the fresh step must not be skipped for having been seen already.
  const initial = store.getState().scan
  let recorded = initial.fromCache ? null : initial.scannedAt
  store.subscribe((state) => {
    const { scan } = state
    if (scan.fromCache || scan.durationMs === null || scan.scannedAt === recorded) return
    recorded = scan.scannedAt
    record('scan', scan.durationMs, `${scan.files.length} files`)
  })

  if (isFpsBadgeEnabled()) showFpsBadge()
  // ?perf=1 on any later route (HashRouter navigations change only the hash) turns the badge on; ?perf=0 off
  window.addEventListener('hashchange', syncFpsBadgeWithUrl)
}

export function resetPerfCollectionForTests(): void {
  window.removeEventListener('hashchange', syncFpsBadgeWithUrl)
  started = false
}
