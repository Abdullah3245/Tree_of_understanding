// src/lib/search/testing.ts — shared fixtures for the search tests: the course sample as scanned files, its index and
// view, and its real extracted texts (pdf.js legacy build + the office/markdown extractors). Test-only; nothing in the
// app imports this module.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { buildSampleBytes } from '@/lib/fs/sampleProvider'
import { toWorkspaceFile } from '@/lib/model/paths'
import type { FilePath, TouIndex, WorkspaceFile } from '@/lib/model/types'
import { courseDataset } from '@/lib/sample/datasets/course'
import { buildView } from '@/lib/store/view'
import { SearchEngine } from '@/lib/search/engine'
import { extractKindOf, extractNonPdf } from '@/lib/search/extractText'
import { extractPdf, type GetDocument } from '@/lib/search/pdfText'
import { conceptStrings } from '@/lib/search/service'

export const ANCHOR = Date.UTC(2026, 10, 15, 12, 0, 0)
const DAY = 86_400_000

export function courseFiles(anchor = ANCHOR): WorkspaceFile[] {
  return courseDataset.docs.map((d, i) =>
    toWorkspaceFile(d.path, 1000 + i, anchor - d.daysAgo * DAY - (d.minutes ?? 0) * 60_000),
  )
}
export function course(opts: { demo?: boolean; index?: TouIndex } = {}) {
  const files = courseFiles()
  const index = opts.index ?? courseDataset.buildIndex(files)
  const view = buildView({ index, files, demoMode: !!opts.demo, studentName: 'Jimmy Chen' })
  return { files, index, view }
}

let texts: Promise<Map<FilePath, string>> | null = null
/** Real text of every course file that has text (≈ 0.5 s once per test file). */
export function courseTexts(): Promise<Map<FilePath, string>> {
  texts ??= (async () => {
    const out = new Map<FilePath, string>()
    for (const d of courseDataset.docs) {
      const kind = extractKindOf(toWorkspaceFile(d.path, 0, 0))
      if (!kind) continue
      const bytes = buildSampleBytes(d)
      const r =
        kind === 'pdf'
          ? await extractPdf(getDocument as unknown as GetDocument, bytes)
          : extractNonPdf(kind, bytes)
      out.set(d.path, r.text)
    }
    return out
  })()
  return texts
}

export async function courseEngine(index: TouIndex, files: readonly WorkspaceFile[]): Promise<SearchEngine> {
  const all = await courseTexts()
  const concepts = conceptStrings(index)
  const engine = new SearchEngine()
  for (const f of files) {
    const text = all.get(f.path) ?? ''
    engine.upsert({
      path: f.path,
      size: f.size,
      modified: f.modified,
      state: text ? 'text' : 'none',
      concepts: concepts.get(f.path) ?? '',
      text,
    })
  }
  return engine
}
