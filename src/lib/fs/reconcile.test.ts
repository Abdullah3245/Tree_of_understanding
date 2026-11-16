import { describe, expect, it } from 'vitest'
import { applyReconcile, nameSimilarity, planReconcile } from '@/lib/fs/reconcile'
import type { FileRecord } from '@/lib/model/types'
import { T0, scanFiles, starter, wf } from '@/test/fixtures'

const rec = (size: number, modified: number): FileRecord => ({
  size,
  modified,
  links: [{ conceptId: 'c_bfs', label: 'related to', createdAt: 'x' }],
})

describe('rename detection by size + modified date', () => {
  it('no change → empty plan', () => {
    expect(planReconcile(starter().files, scanFiles())).toEqual({
      renames: [],
      stamps: [],
      missing: [],
      ambiguous: {},
    })
  })
  it('follows a rename + move and is idempotent', () => {
    const scan = scanFiles().map((f) =>
      f.path.endsWith('BFS_shortest_paths.pdf')
        ? wf('Algorithms/Archive/bfs-and-shortest-paths (final).pdf', f.size, f.modified)
        : f,
    )
    const plan = planReconcile(starter().files, scan)
    expect(plan.renames).toEqual([
      {
        from: 'Algorithms/Notes/BFS_shortest_paths.pdf',
        to: 'Algorithms/Archive/bfs-and-shortest-paths (final).pdf',
      },
    ])
    const index = structuredClone(starter())
    applyReconcile(index, plan, new Map(scan.map((f) => [f.path, f])))
    expect(index.files['Algorithms/Notes/BFS_shortest_paths.pdf']).toBeUndefined()
    expect(index.files['Algorithms/Archive/bfs-and-shortest-paths (final).pdf']!.links).toHaveLength(2)
    expect(planReconcile(index.files, scan).renames).toEqual([])
  })
  it('refreshes the fingerprint after an in-place edit', () => {
    const scan = scanFiles().map((f) =>
      f.path.endsWith('BFS_shortest_paths.pdf') ? wf(f.path, 12000, T0 + 60000) : f,
    )
    const plan = planReconcile(starter().files, scan)
    expect(plan).toMatchObject({
      stamps: ['Algorithms/Notes/BFS_shortest_paths.pdf'],
      renames: [],
      missing: [],
    })
    const index = structuredClone(starter())
    applyReconcile(index, plan, new Map(scan.map((f) => [f.path, f])))
    expect(index.files['Algorithms/Notes/BFS_shortest_paths.pdf']).toMatchObject({
      size: 12000,
      modified: T0 + 60000,
    })
  })
  it('a deleted file stays missing; same size but another date is not a match', () => {
    const plan = planReconcile({ 'a.pdf': rec(10575, T0) }, [
      wf('Other/unrelated.pdf', 10575, T0 + 86_400_000),
    ])
    expect(plan).toMatchObject({ renames: [], missing: ['a.pdf'], ambiguous: {} })
  })
  it('tolerates 2 s of mtime rounding but not more', () => {
    expect(planReconcile({ 'a.pdf': rec(500, T0) }, [wf('b.pdf', 500, T0 + 2000)]).renames).toHaveLength(1)
    expect(planReconcile({ 'a.pdf': rec(500, T0) }, [wf('b.pdf', 500, T0 + 2001)]).renames).toHaveLength(0)
  })
  it('never steals a file that already has a record', () => {
    const plan = planReconcile({ 'a.pdf': rec(500, T0), 'b.pdf': rec(500, T0) }, [wf('b.pdf', 500, T0)])
    expect(plan).toMatchObject({ renames: [], missing: ['a.pdf'] })
  })
  it('two candidates: extension, folder and name decide; a tie is ambiguous', () => {
    const clear = planReconcile({ 'Notes/BFS notes.md': rec(700, T0) }, [
      wf('Notes/BFS notes v2.md', 700, T0),
      wf('Slides/zzz.pptx', 700, T0),
    ])
    expect(clear.renames).toEqual([{ from: 'Notes/BFS notes.md', to: 'Notes/BFS notes v2.md' }])
    const tie = planReconcile({ 'Notes/x.md': rec(700, T0) }, [
      wf('A/q1.md', 700, T0),
      wf('B/q2.md', 700, T0),
    ])
    expect(tie.renames).toEqual([])
    expect(tie.ambiguous).toEqual({ 'Notes/x.md': ['A/q1.md', 'B/q2.md'] })
    expect(tie.missing).toEqual(['Notes/x.md'])
  })
  it('two lost records and two new files with one fingerprint are left to the user, best names first', () => {
    const plan = planReconcile({ 'N/alpha.md': rec(9, T0), 'N/beta.md': rec(9, T0) }, [
      wf('N/beta-renamed.md', 9, T0),
      wf('N/alpha-renamed.md', 9, T0),
    ])
    expect(plan.renames).toEqual([])
    expect(plan.missing).toEqual(['N/alpha.md', 'N/beta.md'])
    expect(plan.ambiguous).toEqual({
      'N/alpha.md': ['N/alpha-renamed.md', 'N/beta-renamed.md'],
      'N/beta.md': ['N/beta-renamed.md', 'N/alpha-renamed.md'],
    })
  })
  describe('look-alike copies (Finder ⌘D keeps size and modified date)', () => {
    const ORIGINAL = 'Algorithms/Notes/BFS_shortest_paths.pdf'
    const COPY = 'Algorithms/Notes/BFS_shortest_paths copy.pdf'
    const DUP = 'Algorithms/Notes/BFS_shortest_paths (1).pdf'
    const records = () => ({ [ORIGINAL]: rec(10575, T0) })
    it('a copy that was already listed never takes the links of the file that moved', () => {
      const before = [wf(ORIGINAL, 10575, T0), wf(DUP, 10575, T0 + 161)]
      const after = [wf(DUP, 10575, T0 + 161), wf('Archive/week3.pdf', 10575, T0)]
      const plan = planReconcile(records(), after, new Set(before.map((f) => f.path)))
      expect(plan.renames).toEqual([{ from: ORIGINAL, to: 'Archive/week3.pdf' }])
      expect(plan.ambiguous).toEqual({})
    })
    it('duplicated and renamed between two listings: both are new, so the user picks', () => {
      const before = new Set([ORIGINAL])
      const after = [wf(COPY, 10575, T0), wf('Algorithms/Notes/Week 3 reading.pdf', 10575, T0)]
      const plan = planReconcile(records(), after, before)
      expect(plan.renames).toEqual([])
      expect(plan.missing).toEqual([ORIGINAL])
      expect(plan.ambiguous[ORIGINAL]).toHaveLength(2)
      expect(plan.ambiguous[ORIGINAL]).toEqual(
        expect.arrayContaining([COPY, 'Algorithms/Notes/Week 3 reading.pdf']),
      )
    })
    it('the original deleted, an older copy left: offered, never followed', () => {
      const before = new Set([ORIGINAL, DUP])
      const plan = planReconcile(records(), [wf(DUP, 10575, T0)], before)
      expect(plan.renames).toEqual([])
      expect(plan).toMatchObject({ missing: [ORIGINAL], ambiguous: { [ORIGINAL]: [DUP] } })
    })
    it('with no earlier listing every unrecorded file is new, and two look-alikes stay ambiguous', () => {
      const plan = planReconcile(records(), [wf(COPY, 10575, T0), wf('Archive/week3.pdf', 10575, T0)])
      expect(plan.renames).toEqual([])
      expect(plan.ambiguous[ORIGINAL]).toEqual([COPY, 'Archive/week3.pdf']) // ordered by name, never chosen by it
    })
  })
  it('similarity', () => {
    expect(nameSimilarity('BFS notes', 'BFS notes')).toBe(1)
    expect(nameSimilarity('BFS notes', 'BFS notes v2')).toBeGreaterThan(0.8)
    expect(nameSimilarity('abc', 'xyz')).toBe(0)
  })
  it('500 records / 500 files plans in < 20 ms', () => {
    const files = Array.from({ length: 500 }, (_, i) => wf(`U${i % 6}/f${i}.pdf`, 1000 + i, T0 + i))
    const records = Object.fromEntries(
      files.map((f, i) => [i % 10 === 0 ? `old/${f.name}` : f.path, rec(f.size, f.modified)]),
    )
    const t = performance.now()
    const plan = planReconcile(records, files)
    const ms = performance.now() - t
    expect(plan.renames).toHaveLength(50)
    expect(ms).toBeLessThan(20)
  })
})
