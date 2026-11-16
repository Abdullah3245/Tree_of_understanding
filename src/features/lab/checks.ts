// src/features/lab/checks.ts — the automatic requirement checks of the Lab page (/lab). No React in this file.
// Every check reads the live workspace, measures, and returns rows a person can read; nothing here changes user data
// permanently (r4-integrity adds links without history and removes them again).
import { AdapterNotWired, type LabAdapters, type LabDepth } from '@/features/lab/adapters'
import { compareIntegrity, copiesOf, snapshotIntegrity } from '@/lib/fs/integrity'
import type { FileSystemProvider } from '@/lib/fs/provider'
import { LAB_ANSWER_KEY } from '@/lib/fs/scan'
import {
  DEFAULT_RELATION,
  RELATION_LABELS,
  TOU_FILENAME,
  type FileEntry,
  type FilePath,
  type Id,
} from '@/lib/model/types'
import { isRecordEmpty, parseTou } from '@/lib/model/validate'
import {
  FPS_BUDGET,
  getMetricsSnapshot,
  getStats,
  METRICS,
  record,
  withinBudget,
  type MetricsSnapshot,
} from '@/lib/perf'
import { BFS_NOTE_PATH, SEARCH_CASES, SUGGESTION_CASES } from '@/lib/sample/datasets/course'
import { M_FIFTY } from '@/lib/sample/datasets/scale'
import { buildView, DEMO_STUDENT_NAME, selectView, type AppState } from '@/lib/store'

export type CheckId =
  | 'r3-listing'
  | 'r4-integrity'
  | 'r5-map'
  | 'r6-focus'
  | 'r8-index'
  | 'r8-reopen'
  | 'r9-search'
  | 'r9-tokens'
  | 'r10-suggest'
  | 'r11-network'
  | 'r11-demo'
  | 'r11-passcode'
  | 'r12-folders'
/** skipped = the open workspace cannot answer this check (the summary says what to load); manual = a person must act first. */
export type CheckStatus = 'pass' | 'fail' | 'skipped' | 'manual'
export interface CheckRow {
  label: string
  value: string
  ok?: boolean // undefined = information only
}
export interface CheckOutcome {
  status: CheckStatus
  summary: string
  rows: CheckRow[]
}
export interface CheckResult extends CheckOutcome {
  id: CheckId
  requirement: string
  title: string
  ms: number
}
export interface CheckContext {
  store: { getState(): AppState }
  workspace: { provider(): FileSystemProvider; flush(): Promise<void> }
  adapters: LabAdapters
}
export interface CheckDef {
  id: CheckId
  requirement: string
  title: string
  run(ctx: CheckContext): Promise<CheckOutcome>
}

export const FONT_HOSTS: readonly string[] = ['fonts.googleapis.com', 'fonts.gstatic.com']
const MIN_LISTED_FILES = 200 // R3
const MIN_INDEXED_FILES = 300 // R9
const SCALE_FILES = 500 // R8
const ms = (value: number) => `${value < 10 ? value.toFixed(1) : Math.round(value)} ms`
const allOk = (rows: CheckRow[]) => rows.every((row) => row.ok !== false)
const done = (rows: CheckRow[], summary: string, failSummary = summary): CheckOutcome =>
  allOk(rows) ? { status: 'pass', summary, rows } : { status: 'fail', summary: failSummary, rows }
const skipped = (summary: string, rows: CheckRow[] = []): CheckOutcome => ({
  status: 'skipped',
  summary,
  rows,
})
const nameOf = (path: FilePath) => path.slice(path.lastIndexOf('/') + 1)
const INDEX_WAIT_MS = 60_000

/** Waits while the search index is still being built (a check run right after opening a workspace), at most 60 s. */
async function waitForIndex(adapters: LabAdapters): Promise<void> {
  const until = performance.now() + INDEX_WAIT_MS
  while (adapters.indexStatus().state === 'indexing' && performance.now() < until)
    await new Promise((resolve) => setTimeout(resolve, 200))
}

/* ── R3 ── */
const listing: CheckDef = {
  id: 'r3-listing',
  requirement: 'R3',
  title: 'Lists the folder with name, type, size and modified date',
  async run({ workspace }) {
    const started = performance.now()
    const scan = await workspace.provider().scan()
    const elapsed = performance.now() - started
    record('scan', elapsed, `${scan.files.length} files`)
    const kinds = new Map<string, number>()
    for (const file of scan.files) kinds.set(file.kind, (kinds.get(file.kind) ?? 0) + 1)
    const wanted = ['pdf', 'markdown', 'pptx', 'docx', 'image']
    const nested = scan.files.filter((f) => f.path.split('/').length >= 3).length
    const complete = scan.files.every(
      (f) => f.name !== '' && f.kind !== undefined && f.size >= 0 && f.modified > 0,
    )
    const rows: CheckRow[] = [
      { label: 'Files listed', value: String(scan.files.length), ok: scan.files.length >= MIN_LISTED_FILES },
      { label: 'Time to list', value: ms(elapsed), ok: withinBudget('scan', elapsed) },
      {
        label: 'Types',
        value: [...kinds].map(([kind, count]) => `${kind} ${count}`).join(' · '),
        ok: wanted.every((kind) => kinds.has(kind)),
      },
      { label: 'Files two or more folders deep', value: String(nested), ok: nested > 0 },
      {
        label: 'Every file has name, type, size and modified date',
        value: complete ? 'yes' : 'no',
        ok: complete,
      },
    ]
    if (scan.files.length < MIN_LISTED_FILES)
      return skipped(
        `Needs at least ${MIN_LISTED_FILES} files: load the scale data set or open a larger folder.`,
        rows,
      )
    return done(rows, `${scan.files.length} files listed in ${ms(elapsed)}.`)
  },
}

/* ── R4 ── */
const integrity: CheckDef = {
  id: 'r4-integrity',
  requirement: 'R4',
  title: 'Linking one file to three concepts leaves exactly one copy',
  async run({ store, workspace }) {
    const state = store.getState()
    if (state.readOnly) return skipped('This tab is read-only (the workspace is open in another tab).')
    const view = selectView(state)
    const target: FileEntry | undefined =
      view.fileByPath.get(BFS_NOTE_PATH) ?? view.files.find((f) => !f.missing && f.links.length < 3)
    if (!target || target.missing) return skipped('The workspace has no file to link.')
    const preferred: Id[] = ['c_bfs', 'c_shortest', 'c_dijkstra'].filter((id) => view.conceptById.has(id))
    const wanted = (
      preferred.length === 3 ? preferred : state.index.concepts.slice(0, 3).map((c) => c.id)
    ).slice(0, 3)
    const added = wanted.filter((id) => !target.conceptIds.includes(id))
    const provider = workspace.provider()

    const before = await snapshotIntegrity(provider)
    state.maintain((draft) => {
      const rec = (draft.files[target.path] ??= { size: target.size, modified: target.modified, links: [] })
      for (const conceptId of added)
        rec.links.push({ conceptId, label: DEFAULT_RELATION, createdAt: new Date().toISOString() })
    })
    let after
    let linkedNow: number
    let onDisk: number | null = null
    try {
      await workspace.flush()
      linkedNow = store.getState().index.files[target.path]?.links.length ?? 0
      if (provider.capabilities.writeIndex) {
        const parsed = parseTou((await provider.readIndex())?.text ?? '')
        onDisk = parsed.ok ? (parsed.index.files[target.path]?.links.length ?? 0) : -1
      }
      after = await snapshotIntegrity(provider)
    } finally {
      // put the index back exactly as it was
      store.getState().maintain((draft) => {
        const rec = draft.files[target.path]
        if (!rec) return
        rec.links = rec.links.filter((link) => !added.includes(link.conceptId))
        if (isRecordEmpty(rec)) delete draft.files[target.path]
      })
      await workspace.flush()
    }
    const diff = compareIntegrity(before, after)
    const copies = copiesOf(after, target.path)
    const rows: CheckRow[] = [
      { label: 'File', value: target.path },
      { label: 'Concepts linked during the check', value: String(linkedNow), ok: linkedNow >= 3 },
      {
        label: 'Files before / after',
        value: `${before.fileCount} / ${after.fileCount}`,
        ok: before.fileCount === after.fileCount,
      },
      { label: 'SHA-256 of every file unchanged', value: diff.identical ? 'yes' : 'no', ok: diff.identical },
      { label: 'Copies of the file on disk', value: String(copies.length), ok: copies.length === 1 },
      onDisk === null
        ? { label: `Index`, value: 'kept in IndexedDB (a sample workspace has no folder to write to)' }
        : {
            label: `Links for this path in ${TOU_FILENAME}`,
            value: String(onDisk),
            ok: onDisk === linkedNow,
          },
      { label: 'Digest', value: after.digest.slice(0, 16) },
    ]
    return done(
      rows,
      `${after.fileCount} files, identical checksums, 1 copy, ${linkedNow} concepts.`,
      'Files changed while linking.',
    )
  },
}

/* ── R5 ── */
const mapData: CheckDef = {
  id: 'r5-map',
  requirement: 'R5',
  title: 'A map of 50 concepts and 80 labelled edges is available',
  async run({ store }) {
    const view = selectView(store.getState())
    const concepts = view.conceptsByMap.get(M_FIFTY)
    const edges = view.edgesByMap.get(M_FIFTY) ?? []
    if (!concepts) return skipped('Load the scale data set: it contains the map "Fifty concepts".')
    const labels = new Set(edges.map((e) => e.label))
    const five = RELATION_LABELS.filter((label) => label !== DEFAULT_RELATION)
    const rows: CheckRow[] = [
      { label: 'Concepts', value: String(concepts.length), ok: concepts.length === 50 },
      { label: 'Edges', value: String(edges.length), ok: edges.length === 80 },
      {
        label: 'Labels in use',
        value: [...labels].join(' · '),
        ok: five.every((label) => labels.has(label)),
      },
    ]
    return done(
      rows,
      `Open the map with the FPS badge on: panning and zooming must stay above ${FPS_BUDGET} fps.`,
    )
  },
}

/* ── R6 ── */
/**
 * The graph search the highlight must equal, written independently of src/lib/graph (a port of e2e/support/graph.ts):
 * the selected concept + every concept within `depth` hops (edges in both directions) + its chain of parents up to the
 * root, where a concept's parent is the `from` of its first incoming edge (index order) that does not close a cycle.
 * 'all' = no hop limit: everything connected to the selection; separate islands fade.
 */
export function expectedFocus(
  conceptIds: readonly Id[],
  edges: ReadonlyArray<{ from: Id; to: Id }>,
  selected: Id,
  depth: LabDepth,
): Set<Id> {
  if (!conceptIds.includes(selected)) return new Set(conceptIds)
  const neighbours = new Map<Id, Id[]>(conceptIds.map((id) => [id, []]))
  const parent = new Map<Id, Id | null>(conceptIds.map((id) => [id, null]))
  const reaches = (from: Id, target: Id) => {
    for (let at: Id | null = from; at; at = parent.get(at) ?? null) if (at === target) return true
    return false
  }
  for (const e of edges) {
    neighbours.get(e.from)?.push(e.to)
    neighbours.get(e.to)?.push(e.from)
    if (parent.get(e.to) === null && e.from !== e.to && parent.has(e.from) && !reaches(e.from, e.to))
      parent.set(e.to, e.from)
  }
  const bright = new Set<Id>([selected])
  let frontier: Id[] = [selected]
  for (let hop = 0; hop < (depth === 'all' ? Infinity : depth) && frontier.length; hop++) {
    const next: Id[] = []
    for (const id of frontier)
      for (const other of neighbours.get(id) ?? [])
        if (!bright.has(other)) {
          bright.add(other)
          next.push(other)
        }
    frontier = next
  }
  for (let at = parent.get(selected) ?? null; at; at = parent.get(at) ?? null) bright.add(at)
  return bright
}

const focus: CheckDef = {
  id: 'r6-focus',
  requirement: 'R6',
  title: 'Highlighted set equals a breadth-first search plus the path to the root, in under 100 ms',
  async run({ store, adapters }) {
    const state = store.getState()
    const view = selectView(state)
    const mapId = view.conceptsByMap.has(M_FIFTY)
      ? M_FIFTY
      : view.maps.find((m) => (view.conceptsByMap.get(m.id)?.length ?? 0) > 1)?.id
    if (!mapId) return skipped('Needs a map with at least two concepts.')
    const concepts = view.conceptsByMap.get(mapId) ?? []
    const edges = view.edgesByMap.get(mapId) ?? []
    const ids = concepts.map((c) => c.id)
    const indexEdges = state.index.edges.filter((e) => e.mapId === mapId) // index order decides parents
    const depths: LabDepth[] = [1, 2, 'all']
    let slowest = 0
    let sets = 0
    let faded = 0
    const problems: string[] = []
    for (const concept of concepts) {
      for (const depth of depths) {
        const started = performance.now()
        const set = adapters.focusSet(mapId, concept.id, depth)
        slowest = Math.max(slowest, performance.now() - started)
        sets++
        const want = expectedFocus(ids, indexEdges, concept.id, depth)
        faded += ids.length - want.size
        const extra = [...set].filter((id) => !want.has(id))
        const missing = [...want].filter((id) => !set.has(id))
        if (missing.length || extra.length) {
          const name = (id: Id) => view.conceptById.get(id)?.name ?? id
          problems.push(
            `${concept.name}@${depth}: ` +
              [
                missing.length ? `not highlighted: ${missing.slice(0, 3).map(name).join(', ')}` : '',
                extra.length ? `should fade: ${extra.slice(0, 3).map(name).join(', ')}` : '',
              ]
                .filter(Boolean)
                .join('; '),
          )
        }
      }
    }
    const live = getStats('focus:update')
    const rows: CheckRow[] = [
      {
        label: 'Map',
        value: `${view.mapById.get(mapId)?.name} · ${concepts.length} concepts · ${edges.length} edges`,
      },
      {
        label: 'Focus sets equal to the graph search',
        value: `${sets - problems.length} of ${sets} · ${faded} faded concepts compared`,
        ok: problems.length === 0,
      },
      { label: 'Slowest computation', value: ms(slowest), ok: withinBudget('focus:update', slowest) },
      live
        ? {
            label: 'Highlight updates on the map (click → painted)',
            value: `last ${ms(live.last)} · slowest ${ms(live.max)} · ${live.count} samples`,
            ok: withinBudget('focus:update', live.max),
          }
        : {
            label: 'Highlight updates on the map (click → painted)',
            value: 'no samples yet: select concepts and switch the depth on the map',
          },
      ...problems.slice(0, 5).map((problem) => ({ label: 'Problem', value: problem, ok: false })),
    ]
    return done(
      rows,
      `${sets} focus sets match the graph search exactly; slowest ${ms(slowest)}.`,
      `${problems.length} focus sets are wrong or too slow.`,
    )
  },
}

/* ── R8 ── */
const firstIndex: CheckDef = {
  id: 'r8-index',
  requirement: 'R8',
  title: 'First index of 500 files in under 10 s',
  async run({ adapters }) {
    const status = adapters.indexStatus()
    if (status.total < SCALE_FILES)
      return skipped(`Needs the ${SCALE_FILES}-file data set (this workspace has ${status.total} files).`)
    const started = performance.now()
    await adapters.reindex()
    const elapsed = performance.now() - started
    record('index:first', elapsed, `${status.total} files`)
    const after = adapters.indexStatus()
    const rows: CheckRow[] = [
      {
        label: 'Files indexed',
        value: `${after.indexed} of ${after.total}`,
        ok: after.state === 'ready' && after.indexed === after.total,
      },
      {
        label: 'Time to extract the text and build the index',
        value: ms(elapsed),
        ok: withinBudget('index:first', elapsed),
      },
    ]
    return done(rows, `${after.indexed} files indexed from scratch in ${ms(elapsed)}.`)
  },
}

const reopen: CheckDef = {
  id: 'r8-reopen',
  requirement: 'R8',
  title: 'Reopening the app takes under 1 s',
  async run({ store }) {
    const stats = getStats('reopen')
    if (!stats) return skipped('No measurement yet: reload the page.')
    const boot = getStats('boot')
    const files = store.getState().scan.files.length
    const rows: CheckRow[] = [
      {
        label: 'Navigation start → workspace painted',
        value: `${ms(stats.last)} (${stats.lastDetail})`,
        ok: stats.ok,
      },
      {
        label: 'IndexedDB → store',
        value: boot ? ms(boot.last) : 'not measured',
        ok: boot ? boot.ok : undefined,
      },
      { label: 'Files in the workspace', value: String(files) },
    ]
    return done(rows, `This page was usable ${ms(stats.last)} after navigation started (${files} files).`)
  },
}

/* ── R9 ── */
const searchCases: CheckDef = {
  id: 'r9-search',
  requirement: 'R9',
  title: 'Ten phrase queries: expected file in the top 3, each under 100 ms',
  async run({ store, adapters }) {
    const view = selectView(store.getState())
    const cases = SEARCH_CASES.filter((c) => view.fileByPath.has(c.path))
    if (cases.length < SEARCH_CASES.length)
      return skipped(
        'Needs the course files: load the sample workspace or open sample-data/School (Demo mode off).',
      )
    await waitForIndex(adapters)
    let hits = 0
    let slowest = 0
    const rows: CheckRow[] = []
    for (const { query, path } of cases) {
      const started = performance.now()
      const results = await adapters.search(query)
      const elapsed = performance.now() - started
      record('search:query', elapsed, query)
      slowest = Math.max(slowest, elapsed)
      const rank = results.indexOf(path) + 1
      if (rank >= 1 && rank <= 3) hits++
      rows.push({
        label: `“${query}” → ${nameOf(path)}`,
        value: `${rank === 0 ? 'not found' : `rank ${rank}`} · ${ms(elapsed)}`,
        ok: withinBudget('search:query', elapsed) ? (rank >= 1 && rank <= 3 ? true : undefined) : false,
      })
    }
    const status = adapters.indexStatus()
    // D22: R9 is claimed at 300+ files. A workspace that large must have them all in the index; a smaller one (the
    // 83-file sample) is reported for information and points at the scale data set.
    const atScale = status.total >= MIN_INDEXED_FILES
    rows.unshift(
      { label: 'Expected file in the top 3', value: `${hits} of ${cases.length}`, ok: hits >= 9 },
      { label: 'Slowest query', value: ms(slowest), ok: withinBudget('search:query', slowest) },
      atScale
        ? {
            label: 'Files in the index',
            value: `${status.indexed} of ${status.total}`,
            ok: status.indexed >= MIN_INDEXED_FILES,
          }
        : {
            label: 'Files in the index',
            value: `${status.indexed} (load the scale data set for the ${MIN_INDEXED_FILES}-file run)`,
          },
    )
    return done(
      rows,
      `${hits}/${cases.length} in the top 3 · slowest ${ms(slowest)} · ${status.indexed} files indexed.`,
    )
  },
}

const searchTokens: CheckDef = {
  id: 'r9-tokens',
  requirement: 'R9',
  title: 'Tokens type: concept: map: is:starred is:unlinked rel: list exactly the right files',
  async run({ store, adapters }) {
    const view = selectView(store.getState())
    const single = (text: string) => !/\s/.test(text)
    const concept = [...view.conceptById.values()].find(
      (c) => single(c.name) && (view.fileCountByConcept.get(c.id) ?? 0) > 0,
    )
    const map = view.maps.find((m) => single(m.name))
    const label = RELATION_LABELS.find(
      (l) => single(l) && view.files.some((f) => f.links.some((link) => link.label === l)),
    )
    const expectations: Array<[query: string, expected: FileEntry[]]> = [
      ['type:pdf', view.files.filter((f) => f.kind === 'pdf')],
      ['is:starred', view.starred],
      ['is:unlinked', view.unlinked],
    ]
    if (concept) expectations.push([`concept:${concept.name}`, view.filesByConcept.get(concept.id) ?? []])
    if (map) expectations.push([`map:${map.name}`, view.files.filter((f) => f.mapIds.includes(map.id))])
    if (label)
      expectations.push([
        `rel:${label}`,
        view.files.filter((f) => f.links.some((link) => link.label === label)),
      ])
    await waitForIndex(adapters)
    const rows: CheckRow[] = []
    for (const [query, expected] of expectations) {
      const results = await adapters.search(query)
      const want = new Set(expected.map((f) => f.path))
      const same = results.length === want.size && results.every((path) => want.has(path))
      rows.push({ label: query, value: `${results.length} files (expected ${want.size})`, ok: same })
    }
    return done(
      rows,
      `${rows.length} token queries list exactly the expected files.`,
      'A token query lists the wrong files.',
    )
  },
}

/* ── R10 ── */
const suggestions: CheckDef = {
  id: 'r10-suggest',
  requirement: 'R10',
  title: 'Top suggestion is right for at least 8 of 10 unlinked files, under 1 s each, without the network',
  async run({ store, adapters }) {
    const view = selectView(store.getState())
    const cases = SUGGESTION_CASES.filter((c) => view.fileByPath.has(c.path))
    if (cases.length < SUGGESTION_CASES.length)
      return skipped('Needs the ten Downloads/ files of the course sample (Demo mode off).')
    await waitForIndex(adapters)
    const foreign: string[] = []
    const observer =
      typeof PerformanceObserver === 'function'
        ? new PerformanceObserver((list) => {
            for (const entry of list.getEntries())
              if (!entry.name.startsWith(window.location.origin) && !/^(blob|data):/.test(entry.name))
                foreign.push(entry.name)
          })
        : null
    observer?.observe({ type: 'resource' })
    let correct = 0
    let slowest = 0
    const rows: CheckRow[] = []
    try {
      for (const { path, conceptId } of cases) {
        const started = performance.now()
        const got = await adapters.suggest(path)
        const elapsed = performance.now() - started
        record('suggest:file', elapsed, nameOf(path))
        slowest = Math.max(slowest, elapsed)
        if (got === conceptId) correct++
        rows.push({
          label: `${nameOf(path)} → ${view.conceptById.get(conceptId)?.name ?? conceptId}`,
          value: `${got ? (view.conceptById.get(got)?.name ?? got) : 'no suggestion'} · ${ms(elapsed)}`,
          ok: withinBudget('suggest:file', elapsed) ? (got === conceptId ? true : undefined) : false,
        })
      }
      await new Promise((resolve) => setTimeout(resolve, 50)) // let late resource entries arrive
    } finally {
      observer?.disconnect()
    }
    rows.unshift(
      { label: 'Correct top suggestion', value: `${correct} of ${cases.length}`, ok: correct >= 8 },
      { label: 'Slowest file', value: ms(slowest), ok: withinBudget('suggest:file', slowest) },
      {
        label: 'Requests to other hosts during the run',
        value: String(foreign.length),
        ok: foreign.length === 0,
      },
    )
    return done(rows, `${correct}/${cases.length} correct · slowest ${ms(slowest)} · no network request.`)
  },
}

/* ── R10 on real files (D21) ── */
/** The answer key a student puts in the root of their own folder: `{ "path/inside/folder.pdf": "Concept name" }`. */
export const R10_EXPECTED_FILE = LAB_ANSWER_KEY // read with getFile; the folder scan leaves it out of the library
const R10_MIN_SHARE = 0.8 // 8 of 10

/** Parses r10-expected.json. Throws an Error whose message says what to fix. */
export function parseR10Expected(text: string): Array<{ path: FilePath; concept: string }> {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error(`${R10_EXPECTED_FILE} is not valid JSON.`)
  }
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error(`${R10_EXPECTED_FILE} must be an object: { "path/to/file.pdf": "Concept name" }.`)
  const entries = Object.entries(data as Record<string, unknown>).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim() !== '',
  )
  if (entries.length === 0) throw new Error(`${R10_EXPECTED_FILE} lists no files.`)
  return entries.map(([path, concept]) => ({ path: path.replace(/^\.?\//, ''), concept: concept.trim() }))
}

/** D21: the R10 check on the student's own lecture files, against the answer key in the folder root. */
export const suggestOnFolder: CheckDef = {
  id: 'r10-suggest',
  requirement: 'R10',
  title:
    'Top suggestion is right for at least 8 of 10 of your own files, under 1 s each, without the network',
  async run({ store, workspace, adapters }) {
    const state = store.getState()
    if (state.source.kind !== 'folder')
      return skipped(`Open your own folder first; put ${R10_EXPECTED_FILE} in its root.`)
    let text: string
    try {
      text = await (await workspace.provider().getFile(R10_EXPECTED_FILE)).text()
    } catch {
      return skipped(
        `No ${R10_EXPECTED_FILE} in ${state.source.name}. Add one: { "Lectures/week 3.pdf": "Concept name", … } (docs/evidence.md, M10).`,
      )
    }
    const expected = parseR10Expected(text)
    const view = selectView(state)
    const byName = new Map([...view.conceptById.values()].map((c) => [c.name.toLowerCase(), c] as const))
    await waitForIndex(adapters)
    const foreign: string[] = []
    const observer =
      typeof PerformanceObserver === 'function'
        ? new PerformanceObserver((list) => {
            for (const entry of list.getEntries())
              if (!entry.name.startsWith(window.location.origin) && !/^(blob|data):/.test(entry.name))
                foreign.push(entry.name)
          })
        : null
    observer?.observe({ type: 'resource' })
    let correct = 0
    let slowest = 0
    let total = 0
    const rows: CheckRow[] = []
    try {
      for (const { path, concept } of expected) {
        if (!view.fileByPath.has(path)) {
          rows.push({ label: nameOf(path), value: 'not in the folder (check the path)', ok: false })
          continue
        }
        if (!byName.has(concept.toLowerCase())) {
          rows.push({ label: nameOf(path), value: `no concept called “${concept}” in your maps`, ok: false })
          continue
        }
        total++
        const started = performance.now()
        const got = await adapters.suggest(path)
        const elapsed = performance.now() - started
        record('suggest:file', elapsed, nameOf(path))
        slowest = Math.max(slowest, elapsed)
        const gotName = got ? (view.conceptById.get(got)?.name ?? got) : null
        const hit = gotName?.toLowerCase() === concept.toLowerCase()
        if (hit) correct++
        rows.push({
          label: `${nameOf(path)} → ${concept}`,
          value: `${gotName ?? 'no suggestion'} · ${ms(elapsed)}`,
          ok: withinBudget('suggest:file', elapsed) ? (hit ? true : undefined) : false,
        })
      }
      await new Promise((resolve) => setTimeout(resolve, 50))
    } finally {
      observer?.disconnect()
    }
    const needed = Math.ceil(expected.length * R10_MIN_SHARE)
    rows.unshift(
      { label: 'Answer key', value: `${R10_EXPECTED_FILE} · ${expected.length} files` },
      {
        label: 'Correct top suggestion',
        value: `${correct} of ${expected.length} (${needed} needed)`,
        ok: correct >= needed,
      },
      {
        label: 'Slowest file',
        value: total ? ms(slowest) : 'none read',
        ok: total > 0 && withinBudget('suggest:file', slowest),
      },
      {
        label: 'Requests to other hosts during the run',
        value: String(foreign.length),
        ok: foreign.length === 0,
      },
    )
    return done(
      rows,
      `${correct}/${expected.length} of your files correct · slowest ${ms(slowest)} · no network request.`,
    )
  },
}

/* ── R11 ── */
const network: CheckDef = {
  id: 'r11-network',
  requirement: 'R11',
  title: 'Only fonts are loaded from the network; no request carries a file name',
  async run({ store }) {
    const entries = [
      ...performance.getEntriesByType('navigation'),
      ...performance.getEntriesByType('resource'),
    ]
    const hosts = new Map<string, number>()
    const names = selectView(store.getState())
      .files.map((f) => f.name.toLowerCase())
      .filter((name) => name.length >= 6)
    const leaks: string[] = []
    for (const entry of entries) {
      if (/^(blob|data|about):/.test(entry.name)) continue
      const url = new URL(entry.name, window.location.href)
      hosts.set(url.host, (hosts.get(url.host) ?? 0) + 1)
      let text = entry.name
      try {
        text = decodeURIComponent(entry.name)
      } catch {
        /* keep the raw URL */
      }
      text = text.toLowerCase()
      if (url.host !== window.location.host && names.some((name) => text.includes(name)))
        leaks.push(entry.name)
    }
    const rows: CheckRow[] = [...hosts].map(([host, count]) => ({
      label: host === window.location.host ? `${host} (this app)` : host,
      value: `${count} requests`,
      ok: host === window.location.host || FONT_HOSTS.includes(host),
    }))
    rows.push({
      label: 'Requests that contain a file name',
      value: String(leaks.length),
      ok: leaks.length === 0,
    })
    return done(
      rows,
      `${entries.length} requests since this page loaded: this app and Google Fonts only.`,
      'An unexpected host was contacted.',
    )
  },
}

const demoMode: CheckDef = {
  id: 'r11-demo',
  requirement: 'R11',
  title: 'Demo mode removes private files from every list and renames the student',
  async run({ store }) {
    const { index, scan, prefs } = store.getState()
    const input = { index, files: scan.files, studentName: prefs.studentName }
    // build the other variant first so the store's memo ends on the current one
    const first = buildView({ ...input, demoMode: !prefs.demoMode })
    const second = buildView({ ...input, demoMode: prefs.demoMode })
    const [on, off] = prefs.demoMode ? [second, first] : [first, second]
    const secret = new Set(off.files.filter((f) => f.private).map((f) => f.path))
    if (secret.size === 0) return skipped('No file is marked private.')
    const lists: FileEntry[][] = [
      on.files,
      on.unlinked,
      on.missing,
      on.starred,
      [...on.fileByPath.values()],
      ...on.filesByConcept.values(),
    ]
    const leaked = lists.reduce((count, list) => count + list.filter((f) => secret.has(f.path)).length, 0)
    const notes = off.files.filter((f) => f.note && !f.private).length
    const blurred = on.files.filter((f) => f.blurPreview).length
    const rows: CheckRow[] = [
      { label: 'Files marked private', value: String(secret.size) },
      { label: 'Hidden in Demo mode', value: String(on.hiddenCount), ok: on.hiddenCount === secret.size },
      { label: 'Private files left in any list', value: String(leaked), ok: leaked === 0 },
      { label: 'Personal-note previews blurred', value: `${blurred} of ${notes}`, ok: blurred === notes },
      { label: 'Name shown', value: on.displayName, ok: on.displayName === DEMO_STUDENT_NAME },
      { label: 'Demo mode is now', value: prefs.demoMode ? 'on' : 'off' },
    ]
    return done(
      rows,
      `${secret.size} private files hidden everywhere, ${blurred} previews blurred, name “${on.displayName}”.`,
    )
  },
}

const decodedLength = (base64: string): number => {
  try {
    return atob(base64).length
  } catch {
    return 0
  }
}
const passcode: CheckDef = {
  id: 'r11-passcode',
  requirement: 'R11',
  title: 'The passcode is stored only as a salted hash',
  async run({ store }) {
    const stored = store.getState().prefs.passcode
    if (!stored)
      return {
        status: 'manual',
        summary: 'No passcode is set. Set one in Privacy settings, then run this check again.',
        rows: [],
      }
    const fields = Object.keys(stored).sort().join(', ')
    const rows: CheckRow[] = [
      { label: 'Stored fields', value: fields, ok: fields === 'algo, hash, iterations, salt' },
      { label: 'Algorithm', value: stored.algo, ok: stored.algo === 'PBKDF2-SHA-256' },
      { label: 'Iterations', value: String(stored.iterations), ok: stored.iterations >= 100_000 },
      {
        label: 'Salt',
        value: `${decodedLength(stored.salt)} random bytes`,
        ok: decodedLength(stored.salt) >= 16,
      },
      { label: 'Hash', value: `${decodedLength(stored.hash)} bytes`, ok: decodedLength(stored.hash) >= 32 },
    ]
    return done(rows, 'Only the salt and the derived hash are stored; the digits are not.')
  },
}

/* ── R12 ── */
const folders: CheckDef = {
  id: 'r12-folders',
  requirement: 'R12',
  title: 'Folders totals equal the map counts; a file linked to n concepts appears n times',
  async run({ store, adapters }) {
    const view = selectView(store.getState())
    const rows: CheckRow[] = []
    for (const map of view.maps) {
      const stats = view.statsByMap.get(map.id)
      if (!stats) continue
      const tree = adapters.folderRows(map.id)
      const fileRows = tree.filter((row) => row.kind === 'file')
      const folderCount = tree.length - fileRows.length
      const counted = (view.conceptsByMap.get(map.id) ?? []).reduce(
        (sum, c) => sum + (view.fileCountByConcept.get(c.id) ?? 0),
        0,
      )
      const perPath = new Map<FilePath, number>()
      for (const row of fileRows)
        if (row.kind === 'file') perPath.set(row.path, (perPath.get(row.path) ?? 0) + 1)
      const conceptsOfMap = new Set((view.conceptsByMap.get(map.id) ?? []).map((c) => c.id))
      const repeatsOk = [...perPath].every(
        ([path, times]) =>
          times ===
          (view.fileByPath.get(path)?.conceptIds.filter((id) => conceptsOfMap.has(id)).length ?? -1),
      )
      rows.push({
        label: map.name,
        value: `${folderCount} folders · ${fileRows.length} file rows · map: ${stats.concepts} concepts, ${stats.links} links, ${stats.files} files`,
        ok:
          folderCount === stats.concepts &&
          fileRows.length === stats.links &&
          counted === stats.links &&
          perPath.size === stats.files &&
          repeatsOk,
      })
    }
    if (rows.length === 0) return skipped('The workspace has no map.')
    return done(
      rows,
      'Every map: folder rows = concepts, file rows = links, distinct files = the map’s file count.',
      'Folders totals differ from the map.',
    )
  },
}

export const CHECKS: readonly CheckDef[] = [
  listing,
  integrity,
  mapData,
  focus,
  firstIndex,
  reopen,
  searchCases,
  searchTokens,
  suggestions,
  network,
  demoMode,
  passcode,
  folders,
]

/** Runs one check. An unbound adapter → skipped; any other error → fail with the message. Never throws. */
export async function runCheck(def: CheckDef, ctx: CheckContext): Promise<CheckResult> {
  const started = performance.now()
  let outcome: CheckOutcome
  try {
    outcome = await def.run(ctx)
  } catch (error) {
    outcome =
      error instanceof AdapterNotWired
        ? skipped(`${error.message}: bind it in src/features/lab/adapters.ts.`)
        : { status: 'fail', summary: error instanceof Error ? error.message : String(error), rows: [] }
  }
  return {
    id: def.id,
    requirement: def.requirement,
    title: def.title,
    ...outcome,
    ms: Math.round(performance.now() - started),
  }
}

export async function runAllChecks(
  ctx: CheckContext,
  onResult?: (result: CheckResult) => void,
): Promise<CheckResult[]> {
  const results: CheckResult[] = []
  for (const def of CHECKS) {
    const result = await runCheck(def, ctx)
    results.push(result)
    onResult?.(result)
  }
  return results
}

export interface LabReport {
  generatedAt: string
  userAgent: string
  workspace: { id: string; kind: string; name: string; files: number; concepts: number }
  totals: Record<CheckStatus, number>
  budgets: Record<string, number>
  metrics: MetricsSnapshot
  results: CheckResult[]
}
export function buildReport(results: CheckResult[], ctx: Pick<CheckContext, 'store'>): LabReport {
  const state = ctx.store.getState()
  const totals: Record<CheckStatus, number> = { pass: 0, fail: 0, skipped: 0, manual: 0 }
  for (const result of results) totals[result.status]++
  return {
    generatedAt: new Date().toISOString(),
    userAgent: navigator.userAgent,
    workspace: { ...state.source, files: state.scan.files.length, concepts: state.index.concepts.length },
    totals,
    budgets: {
      ...Object.fromEntries(Object.entries(METRICS).map(([name, m]) => [name, m.budgetMs])),
      fps: FPS_BUDGET,
    },
    metrics: getMetricsSnapshot(),
    results,
  }
}
