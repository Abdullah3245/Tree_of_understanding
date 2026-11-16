// src/lib/perf/overlay.ts — the on-screen FPS badge (R5 / R8 live evidence). Plain DOM on purpose: it must not
// cause a React render per frame. Off by default. Turned on for this tab (sessionStorage) by the Lab's switch or by
// `?perf=1` in the address (D16: it replaces the map's HUD), e.g. #/map/m_fifty?perf=1; `?perf=0` turns it off.
import { FPS_BUDGET } from '@/lib/perf/metrics'
import { createFpsMeter, type FpsMeter } from '@/lib/perf/fps'

export const FPS_BADGE_KEY = 'tou:fps'
export const FPS_BADGE_ID = 'tou-fps-badge'
const UPDATE_MS = 500
const LOW_WINDOW = 20 // readings kept for "low" = 10 s

let meter: FpsMeter | null = null
let timer = 0
let lows: number[] = []

/** The `perf` flag of the address: in the query (`/?perf=1`) or in the hash route's query (`#/map/x?perf=1`). */
export function perfFlagFromUrl(
  href: string = typeof location === 'undefined' ? '' : location.href,
): boolean | null {
  let url: URL
  try {
    url = new URL(href)
  } catch {
    return null
  }
  const hashQuery = url.hash.includes('?') ? url.hash.slice(url.hash.indexOf('?')) : ''
  const value = new URLSearchParams(hashQuery).get('perf') ?? url.searchParams.get('perf')
  if (value === '1' || value === 'true') return true
  if (value === '0' || value === 'false') return false
  return null
}

function remember(on: boolean): void {
  try {
    if (on) sessionStorage.setItem(FPS_BADGE_KEY, '1')
    else sessionStorage.removeItem(FPS_BADGE_KEY)
  } catch {
    /* storage blocked: the badge still works until the next reload */
  }
}

export function isFpsBadgeEnabled(): boolean {
  const fromUrl = perfFlagFromUrl()
  if (fromUrl !== null) {
    remember(fromUrl)
    return fromUrl
  }
  try {
    return sessionStorage.getItem(FPS_BADGE_KEY) === '1'
  } catch {
    return false
  }
}

/** Shows or hides the badge when the address carries `perf=1` / `perf=0` (called on start-up and on hashchange). */
export function syncFpsBadgeWithUrl(): void {
  const fromUrl = perfFlagFromUrl()
  if (fromUrl === null) return
  setFpsBadgeEnabled(fromUrl)
}

/** Idempotent. Adds the badge to <body> and starts measuring. */
export function showFpsBadge(): void {
  if (meter || typeof document === 'undefined') return
  const el = document.createElement('div')
  el.id = FPS_BADGE_ID
  el.dataset.testid = 'fps-badge'
  el.setAttribute('aria-hidden', 'true')
  el.dataset.state = 'ok'
  el.title =
    'Frames per second (last second) · lowest in the last 10 s · 95th-percentile frame time. Click to reset.'
  el.style.cssText =
    'position:fixed;right:12px;bottom:40px;z-index:70;padding:4px 10px;border-radius:8px;cursor:pointer;' +
    'font:700 12px/1.4 var(--font-sans,system-ui,sans-serif);font-variant-numeric:tabular-nums;' +
    'color:var(--inverse-foreground);background:var(--inverse);box-shadow:var(--shadow-md);user-select:none'
  el.textContent = '… fps'
  el.addEventListener('click', () => {
    lows = []
  })
  document.body.append(el)
  meter = createFpsMeter()
  meter.start()
  timer = window.setInterval(() => {
    if (!meter) return
    const current = meter.read(1000)
    if (current.frames === 0) return
    lows.push(current.fps)
    if (lows.length > LOW_WINDOW) lows.shift()
    const low = Math.min(...lows)
    el.dataset.fps = String(current.fps)
    el.dataset.low = String(low)
    el.style.background = low < FPS_BUDGET ? 'var(--destructive)' : 'var(--inverse)'
    el.dataset.state = low < FPS_BUDGET ? 'slow' : 'ok'
    el.textContent = `${Math.round(current.fps)} fps · low ${Math.round(low)} · p95 ${current.p95FrameMs} ms`
  }, UPDATE_MS)
}

export function hideFpsBadge(): void {
  window.clearInterval(timer)
  meter?.stop()
  meter = null
  lows = []
  document.getElementById(FPS_BADGE_ID)?.remove()
}

/** Remembers the choice for this tab and shows or hides the badge. */
export function setFpsBadgeEnabled(on: boolean): void {
  remember(on)
  if (on) showFpsBadge()
  else hideFpsBadge()
}
