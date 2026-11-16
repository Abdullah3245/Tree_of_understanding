// R9 and R10 on the real sample corpus: the ten written queries and the ten unlinked lecture files, extracted with the
// same code the worker runs (pdf.js legacy build in Node, the office and markdown extractors), searched through the full
// query path (runSearch), and repeated with the 500-file scale folder added (D22: 583 documents).
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { describe, expect, it } from 'vitest'
import { buildSampleBytes } from '@/lib/fs/sampleProvider'
import { toWorkspaceFile } from '@/lib/model/paths'
import { SEARCH_CASES, SUGGESTION_CASES } from '@/lib/sample/datasets/course'
import { scaleDataset } from '@/lib/sample/datasets/scale'
import { buildStarterMaps } from '@/lib/sample/starter'
import { conceptIndexFor } from '@/lib/search/conceptIndex'
import { extractKindOf, extractNonPdf } from '@/lib/search/extractText'
import { extractPdf, type GetDocument } from '@/lib/search/pdfText'
import { runSearch } from '@/lib/search/run'
import { SuggestionModel, buildConceptProfiles } from '@/lib/search/suggest'
import { course, courseEngine, courseTexts } from '@/lib/search/testing'

const rankOf = (paths: string[], path: string) => paths.indexOf(path) + 1

describe('R9: the ten written test queries', async () => {
  const { index, files, view } = course()
  const engine = await courseEngine(index, files)
  const ctx = { view, engine, concepts: conceptIndexFor(view.conceptById, view.mapById) }

  it.each(SEARCH_CASES)('"$query" puts $path in the top 3', ({ query, path }) => {
    const r = runSearch(query, ctx)
    const rank = rankOf(
      r.files.map((h) => h.entry.path),
      path,
    )
    expect(rank).toBeGreaterThanOrEqual(1)
    expect(rank).toBeLessThanOrEqual(3)
  })

  it('answers at least 9 of 10 in the top 3, and every prefix of every query in under 100 ms', () => {
    let ok = 0
    let worst = 0
    for (const c of SEARCH_CASES) {
      const rank = rankOf(
        runSearch(c.query, ctx).files.map((h) => h.entry.path),
        c.path,
      )
      if (rank >= 1 && rank <= 3) ok++
      for (let n = 1; n <= c.query.length; n++) {
        const r = runSearch(c.query.slice(0, n), ctx)
        worst = Math.max(worst, r.totalMs)
      }
    }
    expect(ok).toBeGreaterThanOrEqual(9)
    expect(worst).toBeLessThan(100)
  })

  it('keeps the Dijkstra lecture first with concept filters', () => {
    const top = (q: string) => runSearch(q, ctx).files.map((h) => h.entry.path)
    expect(top('priority queue concept:Dijkstra')[0]).toBe(SEARCH_CASES[0]!.path)
    expect(top('priority queue -concept:BFS')).toEqual([SEARCH_CASES[0]!.path])
  })
})

describe('R9 at scale: course + 500 generated files', async () => {
  it('still ranks at least 9 of 10 in the top 3', async () => {
    const { index, files, view } = course()
    const engine = await courseEngine(index, files)
    const known = new Set(files.map((f) => f.path))
    for (const d of scaleDataset.docs) {
      if (known.has(d.path)) continue
      const wf = toWorkspaceFile(d.path, 1, 1)
      const kind = extractKindOf(wf)
      // Every text kind, PDFs included (200 of the 500), so the scale folder really competes with the targets.
      const bytes = buildSampleBytes(d)
      const text = !kind
        ? ''
        : kind === 'pdf'
          ? (await extractPdf(getDocument as unknown as GetDocument, bytes)).text
          : extractNonPdf(kind, bytes).text
      engine.upsert({ path: d.path, size: 1, modified: 1, state: text ? 'text' : 'none', concepts: '', text })
    }
    expect(engine.size).toBeGreaterThanOrEqual(300)
    expect(engine.paths().filter((p) => p.endsWith('.pdf') && engine.text(p)).length).toBeGreaterThan(200)
    const ctx = { view, engine, concepts: conceptIndexFor(view.conceptById, view.mapById) }
    let ok = 0
    const ms: number[] = []
    for (const c of SEARCH_CASES) {
      const rank = rankOf(
        runSearch(c.query, ctx).files.map((h) => h.entry.path),
        c.path,
      )
      if (rank >= 1 && rank <= 3) ok++
      for (let n = 1; n <= c.query.length; n++) ms.push(runSearch(c.query.slice(0, n), ctx).totalMs)
    }
    expect(ok).toBeGreaterThanOrEqual(9)
    ms.sort((a, b) => a - b)
    expect(ms[Math.floor(ms.length * 0.95)]!).toBeLessThan(100) // D22: p95 while typing, every prefix
  }, 30_000)
})

describe('R10: suggestions for the ten unlinked lecture files', async () => {
  const texts = await courseTexts()
  const model = new SuggestionModel(buildConceptProfiles(buildStarterMaps()))

  it.each(SUGGESTION_CASES)('$path → $conceptId', ({ path, conceptId }) => {
    const s = model.suggest(path.split('/').pop()!, texts.get(path)!)
    expect(s.top?.conceptId).toBe(conceptId)
    expect(s.ms).toBeLessThan(1000)
  })

  it('is right for at least 8 of 10', () => {
    const good = SUGGESTION_CASES.filter(
      (c) => model.suggest(c.path.split('/').pop()!, texts.get(c.path)!).top?.conceptId === c.conceptId,
    ).length
    expect(good).toBeGreaterThanOrEqual(8)
  })
})
