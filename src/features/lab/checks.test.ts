import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  labAdapters,
  unwiredAdapters,
  type LabAdapters,
  type LabDepth,
  type LabFolderRow,
} from '@/features/lab/adapters'
import {
  buildReport,
  CHECKS,
  parseR10Expected,
  R10_EXPECTED_FILE,
  suggestOnFolder,
  runAllChecks,
  runCheck,
  type CheckContext,
  type CheckId,
  type CheckResult,
} from '@/features/lab/checks'
import { buildGraph, focusSet } from '@/lib/graph/focus'
import { createSampleProvider, type SampleDataset } from '@/lib/fs/sampleProvider'
import { DEFAULT_PREFERENCES, EMPTY_LOCAL, type FilePath, type Id } from '@/lib/model/types'
import { serializeIndex } from '@/lib/model/validate'
import { clearMetrics, record } from '@/lib/perf'
import { courseDataset, SEARCH_CASES, SUGGESTION_CASES } from '@/lib/sample/datasets/course'
import { scaleDataset } from '@/lib/sample/datasets/scale'
import { createAppStore, selectView, type AppStore } from '@/lib/store'
import { T0 } from '@/test/fixtures'

/** Simple stand-ins for the search, graph and folders areas, written against the public view only. */
function fakeAdapters(store: AppStore, overrides: Partial<LabAdapters> = {}): LabAdapters {
  const view = () => selectView(store.getState())
  const adapters: LabAdapters = {
    async search(query) {
      const v = view()
      const phrase = SEARCH_CASES.find((c) => c.query === query)
      if (phrase)
        return [
          phrase.path,
          ...v.files
            .map((f) => f.path)
            .filter((p) => p !== phrase.path)
            .slice(0, 4),
        ]
      let files = v.files
      for (const token of query.split(/\s+/)) {
        const [key, value = ''] = token.split(':')
        if (key === 'type') files = files.filter((f) => f.kind === value || f.ext === value)
        else if (key === 'is')
          files = files.filter((f) => (value === 'starred' ? f.starred : f.links.length === 0))
        else if (key === 'rel') files = files.filter((f) => f.links.some((l) => l.label === value))
        else if (key === 'map')
          files = files.filter((f) => f.mapIds.some((id) => v.mapById.get(id)?.name === value))
        else if (key === 'concept')
          files = files.filter((f) => f.conceptIds.some((id) => v.conceptById.get(id)?.name === value))
      }
      return files.map((f) => f.path)
    },
    indexStatus: () => ({ state: 'ready', indexed: view().files.length, total: view().files.length }),
    reindex: async () => undefined,
    async suggest(path) {
      const hit = SUGGESTION_CASES.find((c) => c.path === path)
      return hit ? (path.endsWith('tutorial 5.pdf') ? 'c_sorting' : hit.conceptId) : null // one deliberate miss: 9 of 10
    },
    // the map engine's own focus computation, fed from this test's store: the check compares it with its search
    focusSet(mapId: Id, conceptId: Id, depth: LabDepth) {
      const v = view()
      const hierarchy = v.hierarchyByMap.get(mapId)
      if (!hierarchy) return new Set<Id>()
      return focusSet(
        buildGraph(v.conceptsByMap.get(mapId) ?? [], v.edgesByMap.get(mapId) ?? [], hierarchy),
        conceptId,
        depth,
      ).nodes
    },
    folderRows(mapId: Id) {
      const v = view()
      const hierarchy = v.hierarchyByMap.get(mapId)
      const rows: LabFolderRow[] = []
      const walk = (conceptId: Id) => {
        rows.push({ kind: 'folder', conceptId })
        for (const file of v.filesByConcept.get(conceptId) ?? [])
          rows.push({ kind: 'file', conceptId, path: file.path })
        for (const child of hierarchy?.childrenOf.get(conceptId) ?? []) walk(child)
      }
      for (const root of hierarchy?.roots ?? []) walk(root)
      return rows
    },
  }
  return { ...adapters, ...overrides }
}

async function open(dataset: SampleDataset, overrides: Partial<LabAdapters> = {}) {
  const store = createAppStore()
  const provider = createSampleProvider(dataset, {
    anchor: T0,
    imports: { list: async () => [], put: async () => undefined },
  })
  const scan = await provider.scan()
  store.getState().hydrate({
    source: provider.source,
    index: dataset.buildIndex(scan.files),
    scan,
    local: EMPTY_LOCAL,
    prefs: DEFAULT_PREFERENCES,
    connection: 'connected',
  })
  const ctx: CheckContext = {
    store,
    workspace: { provider: () => provider, flush: async () => undefined },
    adapters: fakeAdapters(store, overrides),
  }
  return { store, ctx }
}
const byId = (results: CheckResult[]) =>
  Object.fromEntries(results.map((r) => [r.id, r])) as Record<CheckId, CheckResult>
const def = (id: CheckId) => CHECKS.find((c) => c.id === id)!

beforeEach(() => clearMetrics())

describe('Lab checks on the course sample', () => {
  it('runs every check without changing the index or the history', async () => {
    const { store, ctx } = await open(courseDataset)
    const before = serializeIndex(store.getState().index)
    const seen: CheckId[] = []
    const results = byId(await runAllChecks(ctx, (r) => seen.push(r.id)))
    expect(seen).toEqual(CHECKS.map((c) => c.id))
    expect(Object.fromEntries(Object.values(results).map((r) => [r.id, r.status]))).toEqual({
      'r3-listing': 'skipped', // 83 files < 200
      'r4-integrity': 'pass',
      'r5-map': 'skipped', // no fifty-concept map here
      'r6-focus': 'pass',
      'r8-index': 'skipped', // 83 files < 500
      'r8-reopen': 'skipped', // nothing measured yet
      'r9-search': 'pass',
      'r9-tokens': 'pass',
      'r10-suggest': 'pass',
      'r11-network': 'pass',
      'r11-demo': 'pass',
      'r11-passcode': 'manual',
      'r12-folders': 'pass',
    })
    expect(serializeIndex({ ...store.getState().index, updatedAt: JSON.parse(before).updatedAt })).toBe(
      before,
    )
    expect(store.getState().past).toHaveLength(0)
    expect(store.getState().toasts).toHaveLength(0)
    expect(results['r4-integrity'].rows.map((r) => r.value)).toEqual(
      expect.arrayContaining(['Algorithms/Notes/BFS_shortest_paths.pdf', '3', '83 / 83', 'yes', '1']),
    )
    expect(results['r9-search'].summary).toMatch(/^10\/10 in the top 3/)
    expect(results['r10-suggest'].rows[0]).toMatchObject({ value: '9 of 10', ok: true })
    expect(results['r11-demo'].rows.map((r) => r.value)).toEqual(
      expect.arrayContaining(['3', '4 of 4', 'Demo Student']),
    )
    expect(results['r12-folders'].rows).toHaveLength(3)
    expect(results['r9-tokens'].rows.map((r) => r.label)).toEqual(
      expect.arrayContaining([
        'type:pdf',
        'is:starred',
        'is:unlinked',
        'concept:BFS',
        'map:Algorithms',
        'rel:requires',
      ]),
    )
  })

  it('reopen and passcode checks read the recorded metric and the stored record', async () => {
    const { store, ctx } = await open(courseDataset)
    record('reopen', 120, 'reload · from cache')
    expect((await runCheck(def('r8-reopen'), ctx)).status).toBe('pass')
    record('reopen', 1400, 'reload')
    expect((await runCheck(def('r8-reopen'), ctx)).status).toBe('fail')
    const good = {
      algo: 'PBKDF2-SHA-256' as const,
      iterations: 600_000,
      salt: btoa('0123456789abcdef'),
      hash: btoa('x'.repeat(32)),
    }
    store.getState().setPrefs({ passcode: good })
    expect((await runCheck(def('r11-passcode'), ctx)).status).toBe('pass')
    store.getState().setPrefs({ passcode: { ...good, iterations: 1000 } })
    expect((await runCheck(def('r11-passcode'), ctx)).status).toBe('fail')
  })

  it('reports wrong answers as failures', async () => {
    const wrongSearch = await open(courseDataset, { search: async () => ['Downloads/Lecture 7.pdf'] })
    expect((await runCheck(def('r9-search'), wrongSearch.ctx)).status).toBe('fail')
    expect((await runCheck(def('r9-tokens'), wrongSearch.ctx)).status).toBe('fail')
    const noSuggestions = await open(courseDataset, { suggest: async () => null })
    expect((await runCheck(def('r10-suggest'), noSuggestions.ctx)).status).toBe('fail')
    const selfOnly = await open(courseDataset, { focusSet: (_m, id) => new Set([id]) })
    expect((await runCheck(def('r6-focus'), selfOnly.ctx)).status).toBe('fail')
    // a highlight that fades nothing must fail too: the check compares sets, it does not only look for members
    const everything = await open(courseDataset)
    const all = (mapId: Id) =>
      new Set(
        selectView(everything.store.getState())
          .conceptsByMap.get(mapId)!
          .map((c) => c.id),
      )
    everything.ctx.adapters.focusSet = (mapId) => all(mapId)
    const nothingFaded = await runCheck(def('r6-focus'), everything.ctx)
    expect(nothingFaded.status).toBe('fail')
    expect(nothingFaded.rows.some((r) => /should fade/.test(r.value))).toBe(true)
    const shortTree = await open(courseDataset)
    const rows = shortTree.ctx.adapters.folderRows
    shortTree.ctx.adapters.folderRows = (mapId) => rows(mapId).slice(1)
    expect((await runCheck(def('r12-folders'), shortTree.ctx)).status).toBe('fail')
    const broken = await open(courseDataset, {
      search: async () => Promise.reject(new Error('index not built')),
    })
    expect(await runCheck(def('r9-search'), broken.ctx)).toMatchObject({
      status: 'fail',
      summary: 'index not built',
    })
  })

  it('reports unbound adapters as skipped, never as passed', async () => {
    const { ctx } = await open(courseDataset)
    const results = byId(await runAllChecks({ ...ctx, adapters: unwiredAdapters }))
    for (const id of [
      'r6-focus',
      'r8-index',
      'r9-search',
      'r9-tokens',
      'r10-suggest',
      'r12-folders',
    ] as const) {
      expect(results[id].status, id).toBe('skipped')
      expect(results[id].summary).toMatch(/is not wired/)
    }
    expect(results['r4-integrity'].status).toBe('pass')
  })

  it('binds every live adapter to its area (none of them is the "not wired" stand-in)', () => {
    expect(() => labAdapters.focusSet('m_none', 'c_none', 1)).not.toThrow()
    expect(labAdapters.folderRows('m_none')).toEqual([])
    expect(labAdapters.indexStatus()).toMatchObject({ state: expect.any(String), total: expect.any(Number) })
    for (const name of Object.keys(unwiredAdapters) as Array<keyof LabAdapters>)
      expect(labAdapters[name], name).not.toBe(unwiredAdapters[name])
  })

  it('skips the integrity check in a read-only tab and the demo check without private files', async () => {
    const { store, ctx } = await open(courseDataset)
    store.getState().setReadOnly(true)
    expect((await runCheck(def('r4-integrity'), ctx)).status).toBe('skipped')
    store.getState().setReadOnly(false)
    for (const path of [
      'Algorithms/Practice/Midterm 1 — graded.pdf',
      'Biology/Practice/Lab report — feedback.docx',
      'HCI/Notes/Interview notes.md',
    ])
      store.getState().setFilePrivate(path as FilePath, false)
    expect((await runCheck(def('r11-demo'), ctx)).status).toBe('skipped')
  })
})

describe('Lab checks on the scale data set', () => {
  it('passes listing, map, focus, first index, folders; builds a report', async () => {
    const reindex = vi.fn(async () => undefined)
    const { store, ctx } = await open(scaleDataset, { reindex })
    const results = await runAllChecks(ctx)
    const status = Object.fromEntries(results.map((r) => [r.id, r.status]))
    expect(status).toMatchObject({
      'r3-listing': 'pass',
      'r4-integrity': 'pass',
      'r5-map': 'pass',
      'r6-focus': 'pass',
      'r8-index': 'pass',
      'r9-search': 'pass', // the ten phrases belong to the course files
      'r9-tokens': 'pass',
      'r10-suggest': 'pass', // D22: the scale data set includes the 83 course files
      'r11-demo': 'pass',
      'r12-folders': 'pass',
    })
    expect(reindex).toHaveBeenCalledTimes(1)
    expect(byId(results)['r6-focus'].rows[1]).toMatchObject({
      value: expect.stringMatching(/^150 of 150 · \d+ faded/),
      ok: true,
    }) // 50 concepts × 3 depths
    expect(byId(results)['r3-listing'].rows[0]).toMatchObject({ value: '583', ok: true }) // D22
    const report = buildReport(results, ctx)
    expect(report.workspace).toMatchObject({ id: 'scale', kind: 'sample', files: 583, concepts: 227 })
    expect(report.totals.pass + report.totals.fail + report.totals.skipped + report.totals.manual).toBe(
      CHECKS.length,
    )
    expect(report.budgets).toMatchObject({
      scan: 2000,
      'index:first': 10_000,
      reopen: 1000,
      'search:query': 100,
      'focus:update': 100,
      'suggest:file': 1000,
      fps: 50,
    })
    expect(report.metrics.scan?.count).toBe(1)
    expect(store.getState().past).toHaveLength(0)
  })

  it('R9 at 300+ files (D22): fails when fewer than 300 files are in the index', async () => {
    const { ctx } = await open(scaleDataset, {
      indexStatus: () => ({ state: 'ready', indexed: 120, total: 583 }),
    })
    const result = await runCheck(def('r9-search'), ctx)
    expect(result.status).toBe('fail')
    expect(result.rows.find((r) => r.label === 'Files in the index')).toMatchObject({
      value: '120 of 583',
      ok: false,
    })
  })

  it('R9 waits while the index is still being built, then measures', async () => {
    let calls = 0
    const { ctx } = await open(scaleDataset, {
      indexStatus: () =>
        ++calls < 3
          ? { state: 'indexing', indexed: 100, total: 583 }
          : { state: 'ready', indexed: 583, total: 583 },
    })
    const result = await runCheck(def('r9-search'), ctx)
    expect(result.status).toBe('pass')
    expect(calls).toBeGreaterThanOrEqual(3)
    expect(result.rows.find((r) => r.label === 'Files in the index')).toMatchObject({
      value: '583 of 583',
      ok: true,
    })
  })
})

describe('R9 on the 83-file sample', () => {
  it('reports the index size for information and points at the scale data set', async () => {
    const { ctx } = await open(courseDataset)
    const result = await runCheck(def('r9-search'), ctx)
    expect(result.status).toBe('pass')
    const row = result.rows.find((r) => r.label === 'Files in the index')!
    expect(row.ok).toBeUndefined()
    expect(row.value).toMatch(/load the scale data set/)
  })
})

describe('R10 on your own folder (D21)', () => {
  /** The course sample presented as a folder workspace whose root holds `answerKey` as r10-expected.json. */
  async function asFolder(answerKey: string | null, overrides: Partial<LabAdapters> = {}) {
    const { store, ctx } = await open(courseDataset, overrides)
    const sample = ctx.workspace.provider()
    const provider = {
      ...sample,
      async getFile(path: FilePath) {
        if (path !== R10_EXPECTED_FILE) return sample.getFile(path)
        if (answerKey === null) throw new Error('not found')
        return new File([answerKey], R10_EXPECTED_FILE, { type: 'application/json' })
      },
    }
    const folderStore = {
      getState: () => ({
        ...store.getState(),
        source: { id: 'folder' as const, kind: 'folder' as const, name: 'School' },
      }),
    }
    return { ...ctx, store: folderStore, workspace: { ...ctx.workspace, provider: () => provider } }
  }
  const key = Object.fromEntries(
    SUGGESTION_CASES.map((c) => [
      c.path,
      courseDataset.buildIndex([]).concepts.find((k) => k.id === c.conceptId)!.name,
    ]),
  )

  it('parses the answer key and explains a broken one', () => {
    expect(parseR10Expected('{"./Week 3/a.pdf": "BFS", "b.md": " Sorting "}')).toEqual([
      { path: 'Week 3/a.pdf', concept: 'BFS' },
      { path: 'b.md', concept: 'Sorting' },
    ])
    expect(() => parseR10Expected('[1]')).toThrow(/must be an object/)
    expect(() => parseR10Expected('{')).toThrow(/not valid JSON/)
    expect(() => parseR10Expected('{}')).toThrow(/lists no files/)
  })

  it('passes at 8 of 10 by concept name, and skips without a folder or an answer key', async () => {
    const pass = await runCheck(suggestOnFolder, await asFolder(JSON.stringify(key)))
    expect(pass.status).toBe('pass')
    // the stand-in suggester is right for 9 of the 10 downloads
    expect(pass.rows[1]).toMatchObject({ value: '9 of 10 (8 needed)', ok: true })

    const wrongThree = new Set(SUGGESTION_CASES.slice(0, 3).map((c) => c.path))
    const three = await runCheck(
      suggestOnFolder,
      await asFolder(JSON.stringify(key), {
        suggest: async (path) =>
          wrongThree.has(path) ? 'c_hci_1' : SUGGESTION_CASES.find((c) => c.path === path)!.conceptId,
      }),
    )
    expect(three.status).toBe('fail')
    expect(three.rows[1]).toMatchObject({ value: '7 of 10 (8 needed)', ok: false })

    expect((await runCheck(suggestOnFolder, await asFolder(null))).summary).toMatch(/No r10-expected\.json/)
    const { ctx } = await open(courseDataset)
    expect((await runCheck(suggestOnFolder, ctx)).status).toBe('skipped')
  })
})
