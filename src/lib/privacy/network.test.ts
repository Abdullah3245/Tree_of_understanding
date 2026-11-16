import {
  addBlocked,
  addEntries,
  buildReport,
  classifyUrl,
  FONT_FACE_SOURCE,
  findLeaks,
  fontFaceEntries,
  getNetworkSnapshot,
  resetNetworkMonitorForTests,
  subscribeNetwork,
  type RequestRecord,
} from '@/lib/privacy/network'

const ORIGIN = 'http://localhost:4173'
const rec = (url: string, initiator = 'fetch'): RequestRecord => ({
  url,
  ...classifyUrl(url, ORIGIN, initiator),
  initiator,
  at: 0,
  bytes: 0,
  source: 'page',
})
const NAMES = ['BFS_shortest_paths.pdf', 'Midterm 1 — graded.pdf', 'a.md']

beforeEach(() => resetNetworkMonitorForTests())

describe('classifyUrl', () => {
  it('sorts every request into app, fonts, local or other', () => {
    expect(classifyUrl(`${ORIGIN}/assets/index.js`, ORIGIN, 'script')).toEqual({
      host: 'localhost:4173',
      kind: 'app',
    })
    expect(classifyUrl('https://fonts.googleapis.com/css2?family=Cantarell', ORIGIN, 'link').kind).toBe(
      'fonts',
    )
    expect(classifyUrl('https://fonts.gstatic.com/s/cantarell/x.woff2', ORIGIN, 'css').kind).toBe('fonts')
    expect(classifyUrl('blob:http://localhost:4173/1d90', ORIGIN, 'other')).toEqual({
      host: '',
      kind: 'local',
    })
    expect(classifyUrl('data:image/png;base64,AAAA', ORIGIN, 'img').kind).toBe('local')
    expect(classifyUrl('https://example.com/p.gif', ORIGIN, 'img')).toEqual({
      host: 'example.com',
      kind: 'other',
    })
  })
  it('counts a font host as fonts only for a stylesheet or a font, over https', () => {
    expect(classifyUrl('https://fonts.googleapis.com/css2?family=x', ORIGIN, 'fetch').kind).toBe('other')
    expect(classifyUrl('https://fonts.gstatic.com/s/x.woff2', ORIGIN, 'beacon').kind).toBe('other')
    expect(classifyUrl('http://fonts.googleapis.com/css2', ORIGIN, 'link').kind).toBe('other')
  })
})

describe('findLeaks', () => {
  it('finds a file name in a query string or anywhere in a foreign URL, decoded', () => {
    const leaks = findLeaks(
      [
        rec(`${ORIGIN}/api?file=BFS_shortest_paths.pdf`),
        rec('https://fonts.googleapis.com/css2?family=Midterm+1+%E2%80%94+graded.pdf', 'link'),
        rec('https://example.com/BFS_SHORTEST_PATHS.PDF'),
      ],
      NAMES,
    )
    expect(leaks).toHaveLength(3)
  })
  it('ignores the fragment, the app’s own paths, local URLs and names too short to mean anything', () => {
    const leaks = findLeaks(
      [
        rec(`${ORIGIN}/#/map/m_algorithms?file=BFS_shortest_paths.pdf`),
        rec(`${ORIGIN}/assets/BFS_shortest_paths.pdf`),
        rec('blob:http://localhost:4173/BFS_shortest_paths.pdf'),
        rec('https://example.com/?q=a.md'),
      ],
      NAMES,
    )
    expect(leaks).toEqual([])
  })
})

describe('buildReport', () => {
  it('is ok for app files and fonts only, grouped by host with the app first', () => {
    const r = buildReport(
      [
        rec(`${ORIGIN}/assets/a.js`, 'script'),
        rec('https://fonts.gstatic.com/s/a.woff2', 'css'),
        rec('https://fonts.googleapis.com/css2', 'link'),
      ],
      NAMES,
    )
    expect(r).toMatchObject({
      ok: true,
      total: 3,
      counts: { app: 1, fonts: 2, local: 0, other: 0 },
      namesChecked: 3,
    })
    expect(r.hosts.map((h) => h.host)).toEqual([
      'localhost:4173',
      'fonts.googleapis.com',
      'fonts.gstatic.com',
    ])
  })
  it('does not count a request the policy refused, but is not ok while anything was refused', () => {
    const url = 'https://example.com/p.gif?n=Lecture%209.pdf'
    const r = buildReport([rec(url, 'img')], ['Lecture 9.pdf'], [{ url, directive: 'img-src' }])
    expect(r).toMatchObject({ ok: false, total: 0, unexpected: [], leaks: [] })
    expect(r.blocked).toHaveLength(1)
  })
  it('flags a request that reached another host', () => {
    const r = buildReport([rec('https://example.com/x')], NAMES)
    expect(r.ok).toBe(false)
    expect(r.unexpected).toHaveLength(1)
  })
})

describe('font files fetched by the font stylesheet', () => {
  const face = (family: string, status = 'loaded', unicodeRange = 'U+0000-00FF') => ({
    family,
    weight: '400',
    style: 'normal',
    unicodeRange,
    status,
  })
  it('counts each loaded face of a family the page does not declare as one file from fonts.gstatic.com', () => {
    const entries = fontFaceEntries(
      [
        face('"Cantarell"'),
        face('Cantarell', 'loaded', 'U+0100-024F'),
        face('Fjalla One'),
        face('Cantarell', 'unloaded'),
        face('Inter'),
      ],
      new Set(['"Inter"']),
    )
    expect(entries).toHaveLength(3)
    addEntries(entries, FONT_FACE_SOURCE, ORIGIN)
    const r = buildReport(
      [rec('https://fonts.googleapis.com/css2', 'link'), ...getNetworkSnapshot().records],
      NAMES,
    )
    expect(r).toMatchObject({ ok: true, total: 4, counts: { fonts: 4, other: 0 } })
    expect(r.hosts.map((h) => [h.host, h.count])).toEqual([
      ['fonts.googleapis.com', 1],
      ['fonts.gstatic.com', 3],
    ])
  })
  it('does not count the faces twice when the browser reported the font files itself', () => {
    addEntries(fontFaceEntries([face('Cantarell'), face('Fjalla One')]), FONT_FACE_SOURCE, ORIGIN)
    const r = buildReport(
      [rec('https://fonts.gstatic.com/s/a.woff2', 'css'), ...getNetworkSnapshot().records],
      NAMES,
    )
    expect(r.counts.fonts).toBe(1)
  })
})

describe('the live monitor', () => {
  it('records each entry once per source and notifies subscribers', () => {
    let calls = 0
    const stop = subscribeNetwork(() => calls++)
    const entry = {
      name: `${ORIGIN}/assets/a.js`,
      initiatorType: 'script',
      startTime: 12.4,
      transferSize: 300,
    }
    addEntries([entry], 'page', ORIGIN)
    addEntries([entry], 'page', ORIGIN)
    addEntries([entry], 'search-worker', ORIGIN)
    addBlocked('https://example.com/b', 'connect-src')
    stop()
    expect(calls).toBe(3)
    expect(getNetworkSnapshot().records.map((r) => [r.source, r.kind, r.at, r.bytes])).toEqual([
      ['page', 'app', 12, 300],
      ['search-worker', 'app', 12, 300],
    ])
    expect(getNetworkSnapshot().blocked).toEqual([{ url: 'https://example.com/b', directive: 'connect-src' }])
  })
})
