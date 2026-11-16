import { strFromU8 } from 'fflate'
import { describe, expect, it } from 'vitest'
import { buildHierarchy } from '@/lib/graph/hierarchy'
import { extractOfficeText } from '@/lib/fs/officeText'
import { buildSampleBytes, createSampleProvider, type SampleDataset } from '@/lib/fs/sampleProvider'
import { kindFromExt, splitPath } from '@/lib/model/paths'
import { RELATION_LABELS, type TouIndex, type WorkspaceFile } from '@/lib/model/types'
import { parseTou, serializeIndex } from '@/lib/model/validate'
import {
  BFS_NOTE_PATH,
  COURSE_ROWS,
  SEARCH_CASES,
  SUGGESTION_CASES,
  courseDataset,
} from '@/lib/sample/datasets/course'
import { FIFTY_RINGS, M_FIFTY, M_SCALE, SCALE_TOTAL_FILES, scaleDataset } from '@/lib/sample/datasets/scale'
import { CONCEPT_FACTS } from '@/lib/sample/facts'
import { buildStarterMaps } from '@/lib/sample/starter'
import { buildView } from '@/lib/store/view'

const ANCHOR = Date.UTC(2026, 10, 15, 12)
const noImports = { list: async () => [], put: async () => undefined }
async function open(dataset: SampleDataset): Promise<{ files: WorkspaceFile[]; index: TouIndex }> {
  const { files } = await createSampleProvider(dataset, { anchor: ANCHOR, imports: noImports }).scan()
  return { files, index: dataset.buildIndex(files) }
}
/** Plain text of a sample document, read back from its real bytes (PDF content streams are uncompressed). */
function textOf(dataset: SampleDataset, path: string): string {
  const doc = dataset.docs.find((d) => d.path === path)!
  const bytes = buildSampleBytes(doc)
  const { ext } = splitPath(path)
  if (ext === 'docx' || ext === 'pptx')
    return extractOfficeText(bytes, ext)
      .flatMap((s) => [s.heading ?? '', ...s.paragraphs])
      .join(' ')
  const raw = strFromU8(bytes, true)
  if (ext !== 'pdf') return raw
  return [...raw.matchAll(/\((.*)\) Tj/g)].map((m) => m[1]!.replace(/\\([()\\])/g, '$1')).join(' ')
}
const view = (index: TouIndex, files: WorkspaceFile[], demoMode = false) =>
  buildView({ index, files, demoMode, studentName: 'Jimmy Chen' })

describe('starter maps', () => {
  const starter = buildStarterMaps()
  it('has 3 maps, 27 concepts, 23 edges and facts for every concept', () => {
    expect(starter.maps.map((m) => m.name)).toEqual(['Algorithms', 'Biology', 'HCI'])
    expect(starter.concepts).toHaveLength(27)
    expect(starter.edges).toHaveLength(23)
    expect(Object.keys(CONCEPT_FACTS).sort()).toEqual(starter.concepts.map((c) => c.id).sort())
  })
  it('is a valid index: nothing is repaired on a round trip', async () => {
    const { index } = await open(courseDataset)
    const parsed = parseTou(serializeIndex(index))
    expect(parsed.ok && parsed.repairs).toEqual([])
  })
  it('derives the intended hierarchy from the edges', () => {
    const tree = (mapId: string) => {
      const concepts = starter.concepts.filter((c) => c.mapId === mapId)
      const h = buildHierarchy(
        concepts,
        starter.edges.filter((e) => e.mapId === mapId),
      )
      const name = (id: string) => concepts.find((c) => c.id === id)!.name
      const show = (id: string): string =>
        name(id) + (h.childrenOf.get(id)!.length ? ` {${h.childrenOf.get(id)!.map(show).join(', ')}}` : '')
      return h.roots.map(show).join(' | ')
    }
    expect(tree('m_algorithms')).toBe(
      'Graph Theory {BFS {Shortest Paths {Bellman–Ford, Dijkstra}}, DFS} | Sorting | Greedy',
    )
    expect(tree('m_biology')).toBe(
      'Biology {Cell Biology {Cellular respiration, Photosynthesis, Organelles}, Genetics {DNA, RNA, Proteins}, Ecology {Evolution, Ecosystems}}',
    )
    expect(tree('m_hci')).toBe(
      'Human–Computer Interaction {Research, Interaction Design {Prototyping, Accessibility}, Evaluation {Usability Testing}}',
    )
  })
  it('no two concepts of a map sit closer than a node box (220 × 80)', () => {
    for (const a of starter.concepts)
      for (const b of starter.concepts)
        if (a.id < b.id && a.mapId === b.mapId)
          expect(Math.abs(a.x - b.x) >= 220 || Math.abs(a.y - b.y) >= 80, `${a.name} / ${b.name}`).toBe(true)
  })
})

describe('course dataset (the sample workspace)', () => {
  it('lists 83 real files of every kind with unique paths and unique fingerprints', async () => {
    const { files } = await open(courseDataset)
    expect(files).toHaveLength(83)
    expect(new Set(files.map((f) => f.path)).size).toBe(83)
    expect(new Set(files.map((f) => `${f.size}:${f.modified}`)).size).toBe(83)
    const kinds = new Set(files.map((f) => kindFromExt(f.ext)))
    expect([...kinds].sort()).toEqual(['docx', 'image', 'markdown', 'pdf', 'pptx'])
    expect(files.every((f) => f.modified <= ANCHOR && f.size > 100)).toBe(true)
  })
  it('matches the prototype’s counts: 24 / 31 / 18 linked files, BFS 4, Dijkstra 2, 10 unlinked', async () => {
    const { files, index } = await open(courseDataset)
    const v = view(index, files)
    expect(['m_algorithms', 'm_biology', 'm_hci'].map((m) => v.statsByMap.get(m)!.files)).toEqual([
      24, 31, 18,
    ])
    expect(v.fileCountByConcept.get('c_bfs')).toBe(4)
    expect(v.fileCountByConcept.get('c_dijkstra')).toBe(2)
    expect(v.fileCountByConcept.get('c_shortest')).toBe(5)
    expect(v.unlinked).toHaveLength(10)
    expect(v.fileByPath.get(BFS_NOTE_PATH)!.conceptIds).toEqual(['c_bfs', 'c_shortest'])
    expect(v.starred).toHaveLength(3)
    expect(v.missing).toHaveLength(0)
  })
  it('Demo mode hides the 3 private files; 5 personal notes stay but are blurred', async () => {
    const { files, index } = await open(courseDataset)
    const demo = view(index, files, true)
    expect(demo.hiddenCount).toBe(3)
    expect(demo.files).toHaveLength(80)
    expect(demo.files.filter((f) => f.blurPreview)).toHaveLength(4) // the fifth note is private, so it is hidden
    expect(view(index, files).files.filter((f) => f.note)).toHaveLength(5)
    expect(demo.fileByPath.get(BFS_NOTE_PATH)!.blurPreview).toBe(false) // the Jimmy-flow file stays readable
  })
  it('every link targets an existing concept and uses a standard label', async () => {
    const { index } = await open(courseDataset)
    const ids = new Set(index.concepts.map((c) => c.id))
    for (const rec of Object.values(index.files))
      for (const l of rec.links) {
        expect(ids.has(l.conceptId)).toBe(true)
        expect(RELATION_LABELS).toContain(l.label)
      }
  })
  it('a folder without the sample files gets the starter maps and no file records', () => {
    const index = courseDataset.buildIndex([], 'School')
    expect(index.workspaceName).toBe('School')
    expect(index.concepts).toHaveLength(27)
    expect(Object.keys(index.files)).toHaveLength(0)
  })
  it('search cases: the phrase is in the expected file, in at most two other files, and never in a file name', () => {
    expect(SEARCH_CASES).toHaveLength(10)
    const texts = courseDataset.docs
      .filter((d) => d.content)
      .map((d) => ({ path: d.path, text: textOf(courseDataset, d.path).toLowerCase() }))
    for (const { query, path } of SEARCH_CASES) {
      const q = query.toLowerCase()
      const hits = texts.filter((t) => t.text.includes(q)).map((t) => t.path)
      expect(hits, query).toContain(path)
      expect(hits.length, query).toBeLessThanOrEqual(3)
      expect(COURSE_ROWS.some((r) => r.path.toLowerCase().includes(q))).toBe(false)
    }
    expect(textOf(courseDataset, BFS_NOTE_PATH)).toContain('a priority queue replaces the FIFO queue')
  })
  it('suggestion cases: each download names its concept in the text but not in the file name', () => {
    expect(SUGGESTION_CASES).toHaveLength(10)
    const { concepts } = buildStarterMaps()
    for (const { path, conceptId } of SUGGESTION_CASES) {
      const concept = concepts.find((c) => c.id === conceptId)!
      const key = concept.name.toLowerCase().split(/[ –]/)[0]!
      expect(textOf(courseDataset, path).toLowerCase(), path).toContain(key)
      expect(path.toLowerCase()).not.toContain(key)
    }
  })
  it('seeds three recently opened files', () => {
    const local = courseDataset.initialLocal!(ANCHOR)
    expect(local.recent.map((r) => r.path)).toEqual([
      'Algorithms/Notes/BFS notes.md',
      'Algorithms/Practice/Practice set 3.pdf',
      'HCI/Practice/Lab 2 — Usability.pdf',
    ])
    expect(local.recent.every((r) => r.openedAt < ANCHOR)).toBe(true)
  })
})

describe('scale dataset (R8, R9 at 583 files) and the fifty-concept map (R5, R6)', () => {
  it('583 files: the 83 course documents plus 500 generated ones in 30 folders (PLAN D22)', async () => {
    const started = performance.now()
    const { files, index } = await open(scaleDataset)
    expect(performance.now() - started).toBeLessThan(3000)
    expect(SCALE_TOTAL_FILES).toBe(583)
    expect(files).toHaveLength(583)
    expect(scaleDataset.name).toBe('Scale test') // the file count is added by the status bar, never twice
    expect(new Set(files.map((f) => `${f.size}:${f.modified}`)).size).toBe(583)
    expect([...new Set(files.map((f) => f.path.split('/')[0]))].sort()).toEqual([
      'Algorithms',
      'Biology',
      'Downloads',
      'HCI',
      'Unit 1',
      'Unit 2',
      'Unit 3',
      'Unit 4',
      'Unit 5',
      'Unit 6',
    ])
    const generated = files.filter((f) => f.path.startsWith('Unit '))
    expect(generated).toHaveLength(500)
    expect(new Set(generated.map((f) => splitPath(f.path).dir)).size).toBe(30) // 6 units × 5 folders
    const parsed = parseTou(serializeIndex(index))
    expect(parsed.ok && parsed.repairs).toEqual([])
  })
  it('keeps the whole sample workspace: starter maps, course links, flags and recent files', async () => {
    const scale = await open(scaleDataset)
    const course = await open(courseDataset)
    expect(scale.index.maps.map((m) => m.id)).toEqual([
      'm_algorithms',
      'm_biology',
      'm_hci',
      M_SCALE,
      M_FIFTY,
    ])
    const plain = (r: TouIndex['files'][string] | undefined) =>
      r && { ...r, links: r.links.map(({ conceptId, label }) => ({ conceptId, label })) } // createdAt = build time
    for (const [path, record] of Object.entries(course.index.files))
      expect(plain(scale.index.files[path]), path).toEqual(plain(record))
    const v = view(scale.index, scale.files)
    const c = view(course.index, course.files)
    for (const id of ['m_algorithms', 'm_biology', 'm_hci'])
      expect(v.statsByMap.get(id), id).toEqual(c.statsByMap.get(id))
    expect(scaleDataset.initialLocal!(ANCHOR)).toEqual(courseDataset.initialLocal!(ANCHOR))
  })
  it('m_scale: 150 concepts in 6 units, 167 edges, every concept has a file; 30 unlinked, 13 private, 15 notes in all', async () => {
    const { files, index } = await open(scaleDataset)
    const v = view(index, files)
    expect(v.conceptsByMap.get(M_SCALE)).toHaveLength(150)
    expect(v.unitsByMap.get(M_SCALE)).toHaveLength(6)
    expect(v.edgesByMap.get(M_SCALE)).toHaveLength(167)
    expect(v.conceptsByMap.get(M_SCALE)!.every((c) => (v.fileCountByConcept.get(c.id) ?? 0) > 0)).toBe(true)
    expect(v.statsByMap.get(M_SCALE)).toMatchObject({ files: 480 })
    // the map's description states the same numbers the panel and the sidebar show
    expect(v.mapById.get(M_SCALE)!.description).toBe(
      '150 concepts in 6 units. 480 linked files; 20 more wait in Unlinked.',
    )
    expect(v.unlinked).toHaveLength(30) // 10 course downloads + the last 20 generated files
    expect(v.files.filter((f) => f.private)).toHaveLength(13)
    expect(v.files.filter((f) => f.note)).toHaveLength(15)
    expect(view(index, files, true).hiddenCount).toBe(13)
    expect(v.files.filter((f) => f.conceptIds.length === 3).length).toBeGreaterThan(0)
  })
  it('R9 still holds at 583 files: no generated file contains a search phrase', () => {
    const generated = scaleDataset.docs.filter((d) => d.path.startsWith('Unit ') && d.content)
    const texts = generated.map((d) => JSON.stringify(d.content).toLowerCase())
    for (const { query } of SEARCH_CASES)
      expect(
        texts.some((t) => t.includes(query.toLowerCase())),
        query,
      ).toBe(false)
  })
  it('m_fifty has 50 concepts and exactly 80 edges that use all five labels', async () => {
    const { index } = await open(scaleDataset)
    const concepts = index.concepts.filter((c) => c.mapId === M_FIFTY)
    const edges = index.edges.filter((e) => e.mapId === M_FIFTY)
    expect(concepts).toHaveLength(50)
    expect(edges).toHaveLength(80)
    expect(new Set(edges.map((e) => e.label))).toEqual(new Set(RELATION_LABELS.slice(1)))
    const h = buildHierarchy(concepts, edges)
    expect(h.roots).toEqual(['c_f0'])
    expect(Math.max(...h.depthOf.values())).toBe(4)
  })
  it('m_fifty sits on the D19 rings 180 / 360 / 560 / 760, pushed outwards only to clear a neighbour', () => {
    const index = scaleDataset.buildIndex([])
    const concepts = index.concepts.filter((c) => c.mapId === M_FIFTY)
    const h = buildHierarchy(
      concepts,
      index.edges.filter((e) => e.mapId === M_FIFTY),
    )
    const centre = concepts[0]!
    const radius = (id: string) => {
      const c = concepts.find((x) => x.id === id)!
      return Math.hypot(c.x - centre.x, c.y - centre.y)
    }
    for (const c of concepts.slice(1)) {
      const ring = FIFTY_RINGS[h.depthOf.get(c.id)! - 1]!
      expect(radius(c.id), c.name).toBeGreaterThanOrEqual(ring - 1)
      expect(radius(c.id), c.name).toBeLessThan(ring + 260)
    }
    // the first two rings are exact: 100 % zoom centred on c_f0 shows them with their labels (R5 perf test)
    for (const c of concepts.filter((x) => (h.depthOf.get(x.id) ?? 0) <= 2 && x.id !== centre.id))
      expect(Math.abs(radius(c.id) - FIFTY_RINGS[h.depthOf.get(c.id)! - 1]!), c.name).toBeLessThan(1)
    const extent = Math.max(...concepts.map((c) => radius(c.id)))
    expect(extent).toBeLessThan(1000) // was ≈ 1460 before D19
  })
  it('no two concepts of a generated map overlap', async () => {
    const { index } = await open(scaleDataset)
    // m_scale: centres at least 190 apart on one axis or 70 on the other (its names reach the 220-unit node maximum)
    const scale = index.concepts.filter((c) => c.mapId === M_SCALE)
    for (let i = 0; i < scale.length; i++)
      for (let j = i + 1; j < scale.length; j++) {
        const a = scale[i]!
        const b = scale[j]!
        expect(Math.abs(a.x - b.x) >= 190 || Math.abs(a.y - b.y) >= 70, `${a.name} / ${b.name}`).toBe(true)
      }
    // m_fifty: real node boxes (title ≈ 8.5 units per character + 56, clamped 120…220; 56 high) keep a 12-unit gap
    const width = (name: string) => Math.min(220, Math.max(120, 56 + name.length * 8.5))
    const fifty = index.concepts.filter((c) => c.mapId === M_FIFTY)
    for (let i = 0; i < fifty.length; i++)
      for (let j = i + 1; j < fifty.length; j++) {
        const a = fifty[i]!
        const b = fifty[j]!
        const apartX = Math.abs(a.x - b.x) >= (width(a.name) + width(b.name)) / 2 + 12
        const apartY = Math.abs(a.y - b.y) >= 56 + 12
        expect(apartX || apartY, `${a.name} / ${b.name}`).toBe(true)
      }
  })
})
