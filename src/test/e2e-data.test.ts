// Keeps e2e/support/data.ts honest: every constant the end-to-end tests rely on is recomputed from the real data sets.
import { describe, expect, it } from 'vitest'
import {
  COURSE,
  EDGE_LABELS,
  NOTE,
  SCALE,
  SEARCH_CASES,
  SUGGESTION_CASES,
  TOKEN_CASES,
} from '../../e2e/support/data'
import { buildSampleBytes, type SampleDataset } from '@/lib/fs/sampleProvider'
import { toWorkspaceFile } from '@/lib/model/paths'
import {
  BFS_NOTE_PATH,
  courseDataset,
  SEARCH_CASES as REAL_SEARCH,
  SUGGESTION_CASES as REAL_SUGGEST,
} from '@/lib/sample/datasets/course'
import { M_FIFTY, M_SCALE, scaleDataset } from '@/lib/sample/datasets/scale'
import { buildView } from '@/lib/store'
import { T0 } from '@/test/fixtures'

function views(dataset: SampleDataset) {
  const files = dataset.docs.map((d) =>
    toWorkspaceFile(
      d.path,
      buildSampleBytes(d).length,
      T0 - d.daysAgo * 86_400_000 - (d.minutes ?? 0) * 60_000,
    ),
  )
  const index = dataset.buildIndex(files)
  const make = (demoMode: boolean) => buildView({ index, files, demoMode, studentName: COURSE.studentName })
  return { index, normal: make(false), demo: make(true) }
}
const names = (files: Array<{ name: string }>) => files.map((f) => f.name).sort()

describe('e2e constants match the course sample', () => {
  const { normal, demo } = views(courseDataset)

  it('counts', () => {
    expect(NOTE.path).toBe(BFS_NOTE_PATH)
    expect(normal.files).toHaveLength(COURSE.files)
    expect(normal.unlinked).toHaveLength(COURSE.unlinked)
    expect(normal.files.filter((f) => f.links.length > 0)).toHaveLength(COURSE.linked)
    expect(normal.starred).toHaveLength(COURSE.starred)
    for (const [kind, count] of Object.entries(COURSE.kinds))
      expect(
        normal.files.filter((f) => f.kind === kind),
        kind,
      ).toHaveLength(count)
    for (const [id, m] of Object.entries(COURSE.maps)) {
      expect(normal.mapById.get(id)?.name).toBe(m.name)
      expect(normal.statsByMap.get(id)).toEqual({
        concepts: m.concepts,
        edges: m.edges,
        files: m.files,
        links: m.links,
      })
    }
    expect(normal.conceptsByMap.get('m_algorithms')?.map((c) => c.name)).toEqual(COURSE.conceptNames)
    expect(normal.files.filter((f) => f.kind === 'pdf' && f.mapIds.includes('m_algorithms'))).toHaveLength(
      COURSE.pdfInAlgorithms,
    )
  })

  it('concept file lists', () => {
    expect(names(normal.filesByConcept.get('c_bfs') ?? [])).toEqual([...COURSE.bfsFiles].sort())
    expect(names(normal.filesByConcept.get('c_dijkstra') ?? [])).toEqual([...COURSE.dijkstraFiles].sort())
    expect(names(normal.filesByConcept.get('c_sorting') ?? [])).toEqual([...COURSE.sortingFiles].sort())
    expect(normal.fileCountByConcept.get('c_greedy')).toBe(COURSE.greedyFiles)
  })

  it('private files, notes and Demo mode', () => {
    expect(normal.files.filter((f) => f.private).map((f) => f.path)).toEqual(COURSE.privatePaths)
    expect(normal.files.filter((f) => f.note).map((f) => f.path)).toEqual(COURSE.notePaths)
    expect(demo.hiddenCount).toBe(COURSE.demo.hidden)
    expect(demo.files).toHaveLength(COURSE.demo.files)
    expect(demo.files.filter((f) => f.blurPreview)).toHaveLength(COURSE.demo.blurred)
    expect(demo.displayName).toBe(COURSE.demo.name)
    expect(demo.statsByMap.get('m_algorithms')?.files).toBe(COURSE.demo.algorithmsFiles)
    expect(demo.fileCountByConcept.get('c_sorting')).toBe(COURSE.demo.sortingFiles)
    expect(normal.displayName).toBe(COURSE.studentName)
  })

  it('search, suggestion and token cases', () => {
    expect(SEARCH_CASES).toEqual(REAL_SEARCH)
    expect(SUGGESTION_CASES).toEqual(REAL_SUGGEST)
    const byConceptName = (name: string) => {
      const concept = [...normal.conceptById.values()].find((c) => c.name === name)
      return normal.filesByConcept.get(concept?.id ?? '') ?? []
    }
    const expected: Record<string, number> = {
      'type:pdf': normal.files.filter((f) => f.kind === 'pdf').length,
      'concept:BFS': byConceptName('BFS').length,
      'map:Biology': normal.files.filter((f) => f.mapIds.includes('m_biology')).length,
      'is:starred': normal.starred.length,
      'is:unlinked': normal.unlinked.length,
      'rel:requires': normal.files.filter((f) => f.links.some((l) => l.label === 'requires')).length,
      'type:pdf concept:BFS': byConceptName('BFS').filter((f) => f.kind === 'pdf').length,
    }
    expect(Object.fromEntries(TOKEN_CASES.map((t) => [t.query, t.count]))).toEqual(expected)
  })
})

describe('e2e constants match the scale data set', () => {
  const { index, normal } = views(scaleDataset)

  it('counts', () => {
    expect(normal.files).toHaveLength(SCALE.files)
    expect(normal.unlinked).toHaveLength(SCALE.unlinked)
    expect(normal.files.filter((f) => f.links.length > 0)).toHaveLength(SCALE.linked)
    expect(normal.files.filter((f) => f.private)).toHaveLength(SCALE.privateFiles)
    expect(normal.files.filter((f) => f.note)).toHaveLength(SCALE.notes)
    expect(new Set(normal.files.map((f) => f.path.slice(0, f.path.lastIndexOf('/')))).size).toBe(
      SCALE.folders,
    )
    const scale = normal.statsByMap.get(M_SCALE)
    expect(scale).toEqual({
      concepts: SCALE.m_scale.concepts,
      edges: SCALE.m_scale.edges,
      files: SCALE.m_scale.files,
      links: SCALE.m_scale.links,
    })
    const units = normal.unitsByMap.get(M_SCALE) ?? []
    expect(units).toHaveLength(SCALE.m_scale.units)
    for (const unit of units)
      expect(index.concepts.filter((c) => c.unitId === unit.id)).toHaveLength(SCALE.m_scale.perUnit)
    expect(normal.conceptsByMap.get(M_SCALE)?.[0]?.name).toBe(SCALE.m_scale.firstConcept)
    expect(normal.statsByMap.get(M_FIFTY)).toMatchObject({
      concepts: SCALE.m_fifty.concepts,
      edges: SCALE.m_fifty.edges,
    })
    expect(normal.conceptsByMap.get(M_FIFTY)?.[0]?.name).toBe(SCALE.m_fifty.firstConcept)
    expect(new Set(normal.edgesByMap.get(M_FIFTY)?.map((e) => e.label))).toEqual(new Set(EDGE_LABELS))
  })
})
