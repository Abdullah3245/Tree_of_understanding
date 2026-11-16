// e2e/support/probes.ts — measurements taken by the test itself, independent of the app's own meters.
import type { BrowserContext, Locator, Page } from '@playwright/test'

export interface FrameStats {
  frames: number
  seconds: number
  fps: number // frames / seconds
  p95FrameMs: number
  worstFrameMs: number
  slowFrames: number // frames longer than 20 ms (= below 50 fps)
}

/** Starts counting animation frames in the page. Call stopFrameProbe() to get the numbers. */
export async function startFrameProbe(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __frames?: number[]; __frameLoop?: number }
    w.__frames = []
    let last = 0
    const tick = (t: number) => {
      if (last) w.__frames!.push(t - last)
      last = t
      w.__frameLoop = requestAnimationFrame(tick)
    }
    w.__frameLoop = requestAnimationFrame(tick)
  })
}

export async function stopFrameProbe(page: Page): Promise<FrameStats> {
  return page.evaluate(() => {
    const w = window as unknown as { __frames?: number[]; __frameLoop?: number }
    cancelAnimationFrame(w.__frameLoop ?? 0)
    const deltas = (w.__frames ?? []).slice().sort((a, b) => a - b)
    const total = deltas.reduce((n, d) => n + d, 0)
    const at = (q: number) => deltas[Math.min(deltas.length - 1, Math.floor(q * deltas.length))] ?? 0
    const round = (n: number) => Math.round(n * 10) / 10
    return {
      frames: deltas.length,
      seconds: round(total / 1000),
      fps: total > 0 ? round((deltas.length * 1000) / total) : 0,
      p95FrameMs: round(at(0.95)),
      worstFrameMs: round(deltas[deltas.length - 1] ?? 0),
      slowFrames: deltas.filter((d) => d > 20).length,
    }
  })
}

export interface RecordedRequest {
  url: string
  host: string
  method: string
  body: string
}

/**
 * Records every http(s) request of the context (pages, workers, service workers) and every WebSocket.
 * R11: foreignHosts() must be a subset of the two Google Fonts hosts, and leaks(needles) must be empty.
 */
export function recordNetwork(context: BrowserContext, appHost = 'localhost') {
  const requests: RecordedRequest[] = []
  const sockets: string[] = []
  context.on('request', (request) => {
    const url = new URL(request.url())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return
    requests.push({
      url: request.url(),
      host: url.hostname,
      method: request.method(),
      body: request.postData() ?? '',
    })
  })
  context.on('page', (page) => page.on('websocket', (ws) => sockets.push(ws.url())))
  for (const page of context.pages()) page.on('websocket', (ws) => sockets.push(ws.url()))
  return {
    requests,
    sockets,
    foreignHosts: () => [...new Set(requests.map((r) => r.host).filter((h) => h !== appHost))].sort(),
    /** Requests to a foreign host whose URL or body contains one of the needles (file names, phrases from file contents). */
    leaks: (needles: string[]) =>
      requests
        .filter((r) => r.host !== appHost)
        .filter((r) => {
          const haystack = (decodeURIComponent(r.url) + '\n' + r.body).toLowerCase()
          return needles.some((n) => haystack.includes(n.toLowerCase()))
        })
        .map((r) => r.url),
  }
}

export const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com']

/**
 * Click → paint, measured inside the page and independent of the app's own timers: from the `pointerdown` of a real
 * mouse click on `locator` to the first frame after the app changed one of `attributes` (default: the focus
 * attributes of the map contract), plus one MessageChannel task so the frame has been produced. Returns -1 when
 * none of those attributes changed within 2 s. Once a change is seen the time is always reported, however slow.
 */
export async function clickToPaint(
  page: Page,
  locator: Locator,
  attributes: string[] = ['data-dimmed', 'data-selected'],
): Promise<number> {
  await locator.scrollIntoViewIfNeeded()
  await page.evaluate((attributeFilter) => {
    const w = window as unknown as { __clickToPaint?: Promise<number> }
    w.__clickToPaint = new Promise<number>((resolve) => {
      addEventListener(
        'pointerdown',
        (event) => {
          const started = event.timeStamp
          // nothing changed within 2 s (the click led to the same state): -1, the caller checks the state itself.
          // The timer is cleared as soon as a change is seen, so a slow paint is reported, never hidden as -1.
          const noChange = setTimeout(() => {
            observer.disconnect()
            resolve(-1)
          }, 2000)
          const observer = new MutationObserver(() => {
            observer.disconnect()
            clearTimeout(noChange)
            requestAnimationFrame(() => {
              const channel = new MessageChannel()
              channel.port1.onmessage = () => resolve(performance.now() - started)
              channel.port2.postMessage(null)
            })
          })
          observer.observe(document.body, { attributes: true, subtree: true, attributeFilter })
        },
        { once: true, capture: true },
      )
    })
  }, attributes)
  await locator.click()
  return page.evaluate(() => (window as unknown as { __clickToPaint: Promise<number> }).__clickToPaint)
}

/** Every sample of an app timer, read from its User Timing measures `tou:<name>` (src/lib/perf/metrics.ts). */
export async function measures(page: Page, name: string): Promise<number[]> {
  return page.evaluate((n) => performance.getEntriesByName(`tou:${n}`).map((e) => e.duration), name)
}
