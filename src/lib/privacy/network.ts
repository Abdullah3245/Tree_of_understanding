// src/lib/privacy/network.ts — evidence for "nothing but fonts is requested" (R11). Read-only: it observes the browser's own
// Resource Timing records and Content-Security-Policy reports; it never patches fetch and never sends anything.
export const FONT_HOSTS: readonly string[] = ['fonts.googleapis.com', 'fonts.gstatic.com']
/** How the two font hosts may be reached: a stylesheet <link>, and the font files that stylesheet names. */
const FONT_INITIATORS: readonly string[] = ['link', 'css']
/** app = this page's own origin · fonts = Google Fonts, loaded as a stylesheet or a font · local = blob:/data: (never
 *  leaves the computer) · other = anything else */
export type RequestKind = 'app' | 'fonts' | 'local' | 'other'
export interface ResourceEntryLite {
  name: string // the URL
  initiatorType: string
  startTime: number
  transferSize: number
}
export interface RequestRecord {
  url: string
  host: string // '' for local URLs
  kind: RequestKind
  initiator: string // link, css, script, img, fetch, xmlhttprequest, beacon, navigation, other, …
  at: number // ms since the page started
  bytes: number // 0 when the browser does not reveal it (cross-origin, cached)
  source: string // 'page' or the name passed to registerNetworkSource
}
export interface BlockedRequest {
  url: string // 'eval' / 'inline' for script violations
  directive: string
}
export interface HostRow {
  host: string
  kind: RequestKind
  count: number
  bytes: number
}
export interface NetworkReport {
  total: number // requests that left the page (refused attempts are not counted)
  counts: Record<RequestKind, number>
  hosts: HostRow[] // app first, then fonts, local, other; alphabetical inside a kind
  unexpected: RequestRecord[] // kind 'other' and not refused: something reached a host it should not
  leaks: RequestRecord[] // a request whose URL carries a workspace file name
  blocked: BlockedRequest[] // attempts the browser refused because of the Content-Security-Policy
  namesChecked: number
  ok: boolean // no unexpected host, no leak, nothing refused
}

export function classifyUrl(
  url: string,
  origin: string,
  initiator = 'link',
): { host: string; kind: RequestKind } {
  if (/^(blob|data|about):/i.test(url)) return { host: '', kind: 'local' }
  let parsed: URL
  let page: URL
  try {
    parsed = new URL(url, origin)
    page = new URL(origin)
  } catch {
    return { host: '?', kind: 'other' }
  }
  if (parsed.host === page.host && /^(https?|wss?):$/.test(parsed.protocol))
    return { host: parsed.host, kind: 'app' }
  const fonts =
    parsed.protocol === 'https:' &&
    FONT_HOSTS.includes(parsed.hostname) &&
    FONT_INITIATORS.includes(initiator)
  return { host: parsed.host || '?', kind: fonts ? 'fonts' : 'other' }
}

const decode = (text: string): string => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}
/** The part of a request that could carry user data: the whole URL for other hosts, only the query string for the app's
 *  own files. The #fragment never leaves the browser and is ignored. */
function carrier(record: RequestRecord): string {
  if (record.kind === 'local') return ''
  const sent = record.url.split('#')[0]!
  const cut = sent.indexOf('?')
  const part = record.kind === 'app' ? (cut === -1 ? '' : sent.slice(cut)) : sent
  return decode(part.replace(/\+/g, ' ')).toLowerCase()
}
/** Requests whose URL contains the name of a workspace file. Names shorter than 6 characters or without a dot are ignored. */
export function findLeaks(records: readonly RequestRecord[], fileNames: readonly string[]): RequestRecord[] {
  const needles = [
    ...new Set(fileNames.filter((n) => n.length >= 6 && n.includes('.')).map((n) => n.toLowerCase())),
  ]
  if (needles.length === 0) return []
  return records.filter((record) => {
    const text = carrier(record)
    return text !== '' && needles.some((needle) => text.includes(needle))
  })
}

/* ── font files fetched by the Google Fonts stylesheet ──
 * The browser fetches the font files (fonts.gstatic.com) on behalf of a cross-origin stylesheet, and Chrome leaves
 * those fetches out of the page's Resource Timing. The page can still see every font face that finished loading
 * (`document.fonts`), so each loaded face of a family the page does not declare itself is counted as one font file
 * from fonts.gstatic.com: one face is one woff2 file (Google splits a family into unicode-range subsets, and only the
 * subsets the page actually uses are fetched and marked "loaded"). */
export const FONT_FILE_HOST = 'fonts.gstatic.com'
export const FONT_FACE_SOURCE = 'document.fonts'
export interface FontFaceLite {
  family: string
  weight: string
  style: string
  unicodeRange: string
  status: string // 'unloaded' | 'loading' | 'loaded' | 'error'
}
const unquote = (family: string) => family.trim().replace(/^["']|["']$/g, '')

/** One timing-like entry per loaded font face whose family is not declared by the page's own stylesheets. */
export function fontFaceEntries(
  faces: Iterable<FontFaceLite>,
  ownFamilies: ReadonlySet<string> = new Set(),
): ResourceEntryLite[] {
  const own = new Set([...ownFamilies].map((f) => unquote(f).toLowerCase()))
  const out: ResourceEntryLite[] = []
  for (const face of faces) {
    const family = unquote(face.family)
    if (face.status !== 'loaded' || own.has(family.toLowerCase())) continue
    const range = face.unicodeRange && face.unicodeRange !== 'U+0-10FFFF' ? ` · ${face.unicodeRange}` : ''
    out.push({
      // Not a real address (the page is never told it): the host, then which face the file holds.
      name: `https://${FONT_FILE_HOST}/ (font file: ${family} ${face.weight} ${face.style}${range})`,
      initiatorType: 'css',
      startTime: 0,
      transferSize: 0,
    })
  }
  return out
}

/** Families the app declares itself in readable (same-origin) stylesheets: those files are counted as app files. */
function ownFontFamilies(): Set<string> {
  const families = new Set<string>()
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules // throws for a cross-origin sheet such as Google's
    } catch {
      continue
    }
    for (const rule of Array.from(rules))
      if (rule instanceof CSSFontFaceRule) families.add(rule.style.getPropertyValue('font-family'))
  }
  return families
}

function recordFontFaces(): void {
  if (typeof document === 'undefined' || !document.fonts) return
  addEntries(
    fontFaceEntries(document.fonts as unknown as Iterable<FontFace>, ownFontFamilies()),
    FONT_FACE_SOURCE,
  )
}

const KIND_ORDER: RequestKind[] = ['app', 'fonts', 'local', 'other']
export function buildReport(
  records: readonly RequestRecord[],
  fileNames: readonly string[],
  blocked: readonly BlockedRequest[] = [],
): NetworkReport {
  // Chrome also writes a timing record (duration 0, status 0) for a request the policy refused: it never left the page.
  const refused = new Set(blocked.map((b) => b.url))
  // If the browser did report the font files itself, the faces counted from document.fonts would count them twice.
  const timedFontFiles = records.some((r) => r.host === FONT_FILE_HOST && r.source !== FONT_FACE_SOURCE)
  const sent = records.filter(
    (r) => !refused.has(r.url) && !(timedFontFiles && r.source === FONT_FACE_SOURCE),
  )
  const counts: Record<RequestKind, number> = { app: 0, fonts: 0, local: 0, other: 0 }
  const rows = new Map<string, HostRow>()
  for (const r of sent) {
    counts[r.kind]++
    const key = `${r.kind} ${r.host}`
    const row = rows.get(key) ?? { host: r.host, kind: r.kind, count: 0, bytes: 0 }
    row.count++
    row.bytes += r.bytes
    rows.set(key, row)
  }
  const hosts = [...rows.values()].sort(
    (a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.host.localeCompare(b.host),
  )
  const unexpected = sent.filter((r) => r.kind === 'other')
  const leaks = findLeaks(sent, fileNames)
  return {
    total: sent.length,
    counts,
    hosts,
    unexpected,
    leaks,
    blocked: [...blocked],
    namesChecked: fileNames.length,
    ok: unexpected.length === 0 && leaks.length === 0 && blocked.length === 0,
  }
}

/* ── the live monitor: one per page, started first thing in main.tsx ── */
export interface NetworkSnapshot {
  records: readonly RequestRecord[]
  blocked: readonly BlockedRequest[]
}
let snapshot: NetworkSnapshot = { records: [], blocked: [] }
let started = false
const seen = new Set<string>()
const listeners = new Set<() => void>()
const sources = new Map<string, () => Promise<ResourceEntryLite[]>>()
const emit = () => {
  for (const listener of listeners) listener()
}

export function addEntries(
  entries: readonly ResourceEntryLite[],
  source = 'page',
  origin = window.location.origin,
): void {
  const fresh: RequestRecord[] = []
  for (const e of entries) {
    const key = `${source}\n${e.name}\n${e.startTime}`
    if (seen.has(key)) continue
    seen.add(key)
    const initiator = e.initiatorType || 'other'
    fresh.push({
      url: e.name,
      ...classifyUrl(e.name, origin, initiator),
      initiator,
      at: Math.round(e.startTime),
      bytes: e.transferSize || 0,
      source,
    })
  }
  if (fresh.length === 0) return
  snapshot = { ...snapshot, records: [...snapshot.records, ...fresh] }
  emit()
}
export function addBlocked(url: string, directive: string): void {
  snapshot = { ...snapshot, blocked: [...snapshot.blocked, { url, directive }] }
  emit()
}
/** Idempotent. Records every request the page has made since navigation (buffered) and from now on. */
export function startNetworkMonitor(): void {
  if (started || typeof PerformanceObserver !== 'function') return
  started = true
  try {
    performance.setResourceTimingBufferSize(5000) // vite dev loads hundreds of modules; the default buffer holds 250
    const lite = (e: PerformanceEntry): ResourceEntryLite => ({
      name: e.name,
      initiatorType: (e as PerformanceResourceTiming).initiatorType ?? e.entryType,
      startTime: e.startTime,
      transferSize: (e as PerformanceResourceTiming).transferSize ?? 0,
    })
    addEntries(performance.getEntriesByType('navigation').map(lite))
    new PerformanceObserver((list) => addEntries(list.getEntries().map(lite))).observe({
      type: 'resource',
      buffered: true,
    })
    document.addEventListener('securitypolicyviolation', (e) =>
      addBlocked(e.blockedURI, e.effectiveDirective),
    )
    if (document.fonts) {
      void document.fonts.ready.then(recordFontFaces)
      document.fonts.addEventListener('loadingdone', recordFontFaces)
    }
  } catch {
    /* an engine without Resource Timing: the panel then shows an empty list and says so */
  }
}
/** A worker (or any other realm) reports its own requests: `read` returns performance.getEntriesByType('resource') from there. */
export function registerNetworkSource(name: string, read: () => Promise<ResourceEntryLite[]>): () => void {
  sources.set(name, read)
  return () => void sources.delete(name)
}
/** Pulls every registered source. A source that fails is skipped. */
export async function refreshNetworkSources(): Promise<void> {
  recordFontFaces()
  await Promise.all(
    [...sources].map(async ([name, read]) => {
      try {
        addEntries(await read(), name)
      } catch {
        /* the worker is gone or busy */
      }
    }),
  )
}
export const getNetworkSnapshot = (): NetworkSnapshot => snapshot
export function subscribeNetwork(listener: () => void): () => void {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}
export const networkSourceNames = (): string[] => ['page', ...sources.keys()]
export function resetNetworkMonitorForTests(): void {
  snapshot = { records: [], blocked: [] }
  seen.clear()
  sources.clear()
  listeners.clear()
}
