import { beforeEach, describe, expect, it, vi } from 'vitest'
import { resetPerfCollectionForTests, startPerfCollection } from '@/lib/perf/collect'
import {
  clearMetrics,
  getMetricsSnapshot,
  getStats,
  METRIC_NAMES,
  METRICS,
  nextPaint,
  record,
  SAMPLE_LIMIT,
  startTimer,
  subscribeMetrics,
  time,
  timeAsync,
  timeToNextPaint,
  withinBudget,
} from '@/lib/perf/metrics'
import {
  FPS_BADGE_ID,
  hideFpsBadge,
  isFpsBadgeEnabled,
  perfFlagFromUrl,
  setFpsBadgeEnabled,
  syncFpsBadgeWithUrl,
} from '@/lib/perf/overlay'
import { createAppStore } from '@/lib/store'
import { scanFiles } from '@/test/fixtures'

beforeEach(() => {
  clearMetrics()
  resetPerfCollectionForTests()
  hideFpsBadge()
  sessionStorage.clear()
  delete document.documentElement.dataset.appReady
})

describe('metrics', () => {
  it('has the budgets of the requirements', () => {
    expect(METRIC_NAMES).toEqual([
      'scan',
      'index:first',
      'boot',
      'reopen',
      'search:query',
      'focus:update',
      'suggest:file',
    ])
    expect(METRICS.scan.budgetMs).toBe(2000)
    expect(METRICS['index:first'].budgetMs).toBe(10_000)
    expect(METRICS.reopen.budgetMs).toBe(1000)
    expect(METRICS['search:query'].budgetMs).toBe(100)
    expect(METRICS['focus:update'].budgetMs).toBe(100)
    expect(METRICS['suggest:file'].budgetMs).toBe(1000)
    expect(withinBudget('search:query', 99.9)).toBe(true)
    expect(withinBudget('search:query', 100)).toBe(false) // "under 100 ms"
  })

  it('keeps last / min / median / p95 / max and notifies subscribers once per sample', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeMetrics(listener)
    for (const ms of [10, 30, 20, 50, 40]) record('search:query', ms, `q${ms}`)
    expect(listener).toHaveBeenCalledTimes(5)
    expect(getStats('search:query')).toMatchObject({
      count: 5,
      last: 40,
      min: 10,
      median: 30,
      p95: 50,
      max: 50,
      lastDetail: 'q40',
      ok: true,
    })
    unsubscribe()
    record('search:query', 120)
    expect(listener).toHaveBeenCalledTimes(5)
    expect(getStats('search:query')?.ok).toBe(false)
  })

  it('gives a stable snapshot between samples and a new one after a sample', () => {
    const a = getMetricsSnapshot()
    expect(getMetricsSnapshot()).toBe(a)
    record('scan', 34, '520 files')
    const b = getMetricsSnapshot()
    expect(b).not.toBe(a)
    expect(getMetricsSnapshot()).toBe(b)
    clearMetrics('scan')
    expect(getStats('scan')).toBeUndefined()
  })

  it(`keeps at most ${SAMPLE_LIMIT} samples and ignores invalid ones`, () => {
    for (let i = 0; i < SAMPLE_LIMIT + 50; i++) record('focus:update', i)
    record('focus:update', Number.NaN)
    record('focus:update', -1)
    expect(getStats('focus:update')).toMatchObject({ count: SAMPLE_LIMIT, min: 50, max: SAMPLE_LIMIT + 49 })
  })

  it('writes a User Timing measure named tou:<metric>', () => {
    performance.clearMeasures()
    record('suggest:file', 12, 'Lecture 7.pdf')
    record('boot', 3, '', false)
    expect(performance.getEntriesByName('tou:suggest:file')).toHaveLength(1)
    expect(performance.getEntriesByName('tou:boot')).toHaveLength(0)
  })

  it('startTimer records once; time and timeAsync record even when the function throws', async () => {
    const end = startTimer('scan')
    expect(end('a')).toBeGreaterThanOrEqual(0)
    end('b')
    expect(getStats('scan')).toMatchObject({ count: 1, lastDetail: 'a' })
    expect(time('search:query', () => 7, 'x')).toBe(7)
    expect(() =>
      time('search:query', () => {
        throw new Error('boom')
      }),
    ).toThrow('boom')
    await expect(timeAsync('index:first', async () => 'done')).resolves.toBe('done')
    await expect(
      timeAsync('index:first', async () => {
        throw new Error('nope')
      }),
    ).rejects.toThrow('nope')
    expect(getStats('search:query')?.count).toBe(2)
    expect(getStats('index:first')?.count).toBe(2)
  })

  it('nextPaint resolves after a frame and timeToNextPaint measures from the given start', async () => {
    const before = performance.now()
    expect(await nextPaint()).toBeGreaterThanOrEqual(before)
    const ms = await timeToNextPaint('focus:update', performance.now() - 25, 'c_bfs')
    expect(ms).toBeGreaterThanOrEqual(25)
    expect(getStats('focus:update')).toMatchObject({ count: 1, lastDetail: 'c_bfs' })
  })
})

describe('badge and start-up collection', () => {
  it('shows and hides the badge and remembers the choice for the tab', () => {
    expect(isFpsBadgeEnabled()).toBe(false)
    setFpsBadgeEnabled(true)
    setFpsBadgeEnabled(true)
    expect(document.querySelectorAll(`#${FPS_BADGE_ID}`)).toHaveLength(1)
    expect(document.getElementById(FPS_BADGE_ID)).toHaveAttribute('aria-hidden', 'true')
    expect(isFpsBadgeEnabled()).toBe(true)
    setFpsBadgeEnabled(false)
    expect(document.getElementById(FPS_BADGE_ID)).toBeNull()
    expect(isFpsBadgeEnabled()).toBe(false)
  })

  it('reads ?perf=1 / ?perf=0 from the query or the hash route (D16) and follows it', () => {
    expect(perfFlagFromUrl('http://localhost:5173/#/map/m_fifty?perf=1')).toBe(true)
    expect(perfFlagFromUrl('http://localhost:5173/?perf=1#/map/m_fifty')).toBe(true)
    expect(perfFlagFromUrl('http://localhost:5173/#/map/m_fifty?concept=c_f0&perf=0')).toBe(false)
    expect(perfFlagFromUrl('http://localhost:5173/#/map/m_fifty')).toBeNull()
    expect(perfFlagFromUrl('not a url')).toBeNull()
    const before = window.location.href
    try {
      window.history.replaceState(null, '', '/#/map/m_fifty?perf=1')
      expect(isFpsBadgeEnabled()).toBe(true)
      syncFpsBadgeWithUrl()
      expect(document.getElementById(FPS_BADGE_ID)).not.toBeNull()
      window.history.replaceState(null, '', '/#/map/m_fifty') // no flag: the tab keeps the choice
      expect(isFpsBadgeEnabled()).toBe(true)
      window.history.replaceState(null, '', '/#/map/m_fifty?perf=0')
      syncFpsBadgeWithUrl()
      expect(document.getElementById(FPS_BADGE_ID)).toBeNull()
      expect(isFpsBadgeEnabled()).toBe(false)
    } finally {
      window.history.replaceState(null, '', before)
    }
  })

  it('records boot, reopen and every fresh scan, once', async () => {
    performance.clearMeasures()
    performance.measure('tou:boot', { start: 0, duration: 4 })
    const store = createAppStore()
    startPerfCollection(store)
    startPerfCollection(store) // StrictMode
    expect(getStats('boot')?.last).toBe(4)
    await nextPaint()
    await Promise.resolve()
    expect(getStats('reopen')?.count).toBe(1)
    expect(document.documentElement.dataset.appReady).toBe('true')
    const files = scanFiles()
    store.getState().setScan({ files, scannedAt: 1000, durationMs: 34, truncated: false }, true) // from cache: ignored
    expect(getStats('scan')).toBeUndefined()
    store.getState().setScan({ files, scannedAt: 2000, durationMs: 41, truncated: false })
    expect(getStats('scan')).toMatchObject({ count: 1, last: 41, lastDetail: `${files.length} files` })
    store.getState().toggleFileStar(files[0]!.path) // unrelated change: no new sample
    expect(getStats('scan')?.count).toBe(1)
    // opening a folder: the listing arrives once as cached, then the SAME listing is stored as fresh → one sample
    store.getState().setScan({ files, scannedAt: 3000, durationMs: 18, truncated: false }, true)
    expect(getStats('scan')?.count).toBe(1)
    store.getState().setScan({ files, scannedAt: 3000, durationMs: 18, truncated: false })
    expect(getStats('scan')).toMatchObject({ count: 2, last: 18 })
  })
})
