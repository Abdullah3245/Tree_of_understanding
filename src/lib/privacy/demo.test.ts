import { createSampleProvider, type SampleDataset } from '@/lib/fs/sampleProvider'
import { splitPath } from '@/lib/model/paths'
import type { TouIndex, WorkspaceFile, WorkspaceView } from '@/lib/model/types'
import {
  BLUR_PLACEHOLDER,
  canOpenFile,
  demoPreview,
  demoSummary,
  filterVisible,
  identityOf,
  isHiddenPath,
  looksLikePersonalNote,
  redactText,
  safeFileName,
  suggestNotes,
  withoutHiddenFile,
} from '@/lib/privacy/demo'
import { BFS_NOTE_PATH, courseDataset } from '@/lib/sample/datasets/course'
import { scaleDataset } from '@/lib/sample/datasets/scale'
import { buildView } from '@/lib/store/view'
import { wf } from '@/test/fixtures'

const ANCHOR = Date.UTC(2026, 10, 15, 12)
const noImports = { list: async () => [], put: async () => undefined }
async function open(dataset: SampleDataset): Promise<{ files: WorkspaceFile[]; index: TouIndex }> {
  const { files } = await createSampleProvider(dataset, { anchor: ANCHOR, imports: noImports }).scan()
  return { files, index: dataset.buildIndex(files) }
}
const view = (index: TouIndex, files: WorkspaceFile[], demoMode: boolean, studentName = 'Jimmy Chen') =>
  buildView({ index, files, demoMode, studentName })
const privatePaths = (index: TouIndex) =>
  Object.entries(index.files)
    .filter(([, rec]) => rec.private)
    .map(([path]) => path)

/** Every path that any collection of the view can hand to a screen. */
function everyPath(v: WorkspaceView): string[] {
  return [
    ...v.files.map((f) => f.path),
    ...v.fileByPath.keys(),
    ...[...v.filesByConcept.values()].flat().map((f) => f.path),
    ...v.unlinked.map((f) => f.path),
    ...v.missing.map((f) => f.path),
    ...v.starred.map((f) => f.path),
  ]
}
/** The numbers different screens print must agree with each other, with Demo mode on or off. */
function expectConsistent(v: WorkspaceView) {
  for (const map of v.maps) {
    const stats = v.statsByMap.get(map.id)!
    const concepts = v.conceptsByMap.get(map.id) ?? []
    const perConcept = concepts.map((c) => v.fileCountByConcept.get(c.id) ?? 0)
    const rows = concepts.flatMap((c) => v.filesByConcept.get(c.id) ?? [])
    expect(perConcept.reduce((a, b) => a + b, 0)).toBe(stats.links) // node counts add up to the Folders rows
    expect(rows).toHaveLength(stats.links)
    expect(new Set(rows.map((f) => f.path)).size).toBe(stats.files) // sidebar, Home card, canvas caption, Folders toolbar
  }
  const onDisk = v.files.filter((f) => !f.missing)
  expect(v.fileByPath.size).toBe(v.files.length)
  expect(v.unlinked).toHaveLength(onDisk.filter((f) => f.conceptIds.length === 0).length)
  expect(v.starred).toHaveLength(v.files.filter((f) => f.starred).length)
}

describe('Demo mode on the sample workspace', () => {
  it('hides the 3 private files from every collection and keeps every count consistent', async () => {
    const { files, index } = await open(courseDataset)
    const off = view(index, files, false)
    const on = view(index, files, true)
    const hidden = privatePaths(index)
    expect(hidden).toHaveLength(3)
    expectConsistent(off)
    expectConsistent(on)

    const shown = new Set(everyPath(on))
    for (const path of hidden) expect(shown.has(path)).toBe(false)
    expect(on.hiddenCount).toBe(3)
    expect(on.files.length + on.hiddenCount).toBe(off.files.length) // 80 + 3 = 83: nothing else moved
    expect(on.files.map((f) => f.path)).toEqual(off.files.filter((f) => !f.private).map((f) => f.path))

    const count = (v: WorkspaceView, mapId: string) => v.statsByMap.get(mapId)!.files
    expect(['m_algorithms', 'm_biology', 'm_hci'].map((m) => count(off, m))).toEqual([24, 31, 18])
    expect(['m_algorithms', 'm_biology', 'm_hci'].map((m) => count(on, m))).toEqual([23, 30, 17])
    expect(off.fileCountByConcept.get('c_sorting')).toBe(3)
    expect(on.fileCountByConcept.get('c_sorting')).toBe(2) // "Midterm 1 — graded.pdf" is private
    expect(on.fileCountByConcept.get('c_bfs')).toBe(off.fileCountByConcept.get('c_bfs')) // Jimmy's flow is untouched
    expect(on.unlinked).toHaveLength(off.unlinked.length)
  })

  it('summarises what Demo mode does, with the same numbers on and off', async () => {
    const { files, index } = await open(courseDataset)
    expect(demoSummary(view(index, files, false))).toEqual({
      on: false,
      privateCount: 3,
      noteCount: 5,
      visibleFiles: 83,
    })
    expect(demoSummary(view(index, files, true))).toEqual({
      on: true,
      privateCount: 3,
      noteCount: 4,
      visibleFiles: 80,
    })
  })

  it('blurs personal notes, never the Jimmy-flow file, and blurred files cannot be opened', async () => {
    const { files, index } = await open(courseDataset)
    const on = view(index, files, true)
    const blurred = on.files.filter((f) => f.blurPreview)
    expect(blurred.map((f) => f.name).sort()).toEqual([
      'BFS notes.md',
      'Dijkstra worked example.md',
      'Ecology field notes.md',
      'Exam revision.md',
    ])
    expect(blurred.every((f) => !canOpenFile(f))).toBe(true)
    const jimmy = on.fileByPath.get(BFS_NOTE_PATH)!
    expect(jimmy.blurPreview).toBe(false)
    expect(canOpenFile(jimmy)).toBe(true)
    expect(canOpenFile(undefined)).toBe(false)
    expect(canOpenFile({ blurPreview: false, missing: true })).toBe(false)
    expect(view(index, files, false).files.some((f) => f.blurPreview)).toBe(false)
  })

  it('holds on the 500-file workspace too', async () => {
    const { files, index } = await open(scaleDataset)
    const off = view(index, files, false)
    const on = view(index, files, true)
    expectConsistent(off)
    expectConsistent(on)
    // Counts come from the dataset (its owner pins them in datasets.test.ts).
    const hidden = off.files.filter((f) => f.private).length
    expect(hidden).toBeGreaterThanOrEqual(10)
    expect(on.hiddenCount).toBe(hidden)
    expect(on.files).toHaveLength(off.files.length - hidden)
    const shown = new Set(everyPath(on))
    expect(privatePaths(index).some((p) => shown.has(p))).toBe(false)
  })
})

describe('the student’s name', () => {
  it('is Demo Student everywhere in Demo mode', () => {
    expect(identityOf({ demo: false, displayName: 'Jimmy Chen' })).toEqual({
      name: 'Jimmy Chen',
      greetingName: 'Jimmy',
      initial: 'J',
    })
    expect(identityOf({ demo: true, displayName: 'Demo Student' })).toEqual({
      name: 'Demo Student',
      greetingName: 'Demo Student',
      initial: 'D',
    })
    expect(identityOf({ demo: false, displayName: '   ' })).toEqual({
      name: 'Student',
      greetingName: 'Student',
      initial: 'S',
    })
    expect(identityOf({ demo: false, displayName: 'élise' }).initial).toBe('É')
    const v = buildView({
      index: courseDataset.buildIndex([]),
      files: [],
      demoMode: true,
      studentName: 'Jimmy Chen',
    })
    expect(JSON.stringify(identityOf(v))).not.toContain('Jimmy')
  })
})

describe('previews', () => {
  const secret = 'Dear diary, exam on 12 May.\nI still do not get Dijkstra’s proof!'
  it('redacts every letter and digit and keeps the shape of the text', () => {
    const out = redactText(secret)
    expect(out).toHaveLength(secret.length)
    expect(out.replace(/[\p{L}\p{N}]/gu, '')).toBe(secret.replace(/[\p{L}\p{N}]/gu, '')) // spaces, breaks, punctuation
    for (const word of ['Dear', 'diary', 'exam', 'May', 'Dijkstra', 'proof', '12'])
      expect(out).not.toContain(word)
    expect(out[0]).toBe(out[0]!.toUpperCase()) // capitals stay capitals
    expect(redactText('')).toBe('')
    expect(redactText(secret)).toBe(out) // deterministic: no flicker between renders
  })
  it('passes text through unless the entry is blurred', () => {
    expect(demoPreview({ blurPreview: false }, secret)).toEqual({ text: secret, blurred: false })
    expect(demoPreview(undefined, null)).toEqual({ text: '', blurred: false })
    const blurred = demoPreview({ blurPreview: true }, secret)
    expect(blurred.blurred).toBe(true)
    expect(blurred.text).toBe(redactText(secret))
    expect(demoPreview({ blurPreview: true }, '  ')).toEqual({ text: BLUR_PLACEHOLDER, blurred: true })
    expect(demoPreview({ blurPreview: true }, undefined).text).toBe(BLUR_PLACEHOLDER)
  })
})

describe('raw paths and lists from outside the view', () => {
  const state = (demoMode: boolean) => ({
    prefs: { demoMode },
    index: {
      files: { 'Notes/diary.md': { private: true }, 'Notes/plain.md': {} } as Record<
        string,
        { private?: boolean }
      >,
    },
  })
  const v = buildView({
    index: {
      ...courseDataset.buildIndex([]),
      files: { 'Notes/diary.md': { size: 1, modified: 1, links: [], private: true } },
    },
    files: [wf('Notes/diary.md', 1, 1), wf('Notes/plain.md')],
    demoMode: true,
    studentName: 'x',
  })
  it('knows which paths Demo mode hides', () => {
    expect(isHiddenPath(state(true), 'Notes/diary.md')).toBe(true)
    expect(isHiddenPath(state(false), 'Notes/diary.md')).toBe(false)
    expect(isHiddenPath(state(true), 'Notes/plain.md')).toBe(false)
    expect(isHiddenPath(state(true), 'Nowhere/else.md')).toBe(false)
    expect(safeFileName(state(true), 'Notes/diary.md')).toBeNull()
    expect(safeFileName(state(false), 'Notes/diary.md')).toBe('diary.md')
  })
  it('filters search hits and other lists through the view', () => {
    const hits = [
      { path: 'Notes/diary.md', score: 9 },
      { path: 'Notes/plain.md', score: 3 },
    ]
    expect(filterVisible(hits, v, (h) => h.path)).toEqual([{ path: 'Notes/plain.md', score: 3 }])
  })
  it('takes a hidden file out of the address bar and leaves every other URL alone', () => {
    expect(withoutHiddenFile('?view=map&concept=c_bfs&file=Notes%2Fdiary.md', v)).toBe(
      '?view=map&concept=c_bfs',
    )
    expect(withoutHiddenFile('?file=Notes%2Fdiary.md', v)).toBe('')
    expect(withoutHiddenFile('?view=folders&file=Notes%2Fplain.md', v)).toBeNull()
    expect(withoutHiddenFile('?view=map', v)).toBeNull()
    expect(withoutHiddenFile('?file=Notes%2Fdiary.md', { ...v, demo: false })).toBeNull()
  })
})

describe('recognising personal notes', () => {
  it('suggests text files in a notes folder or with a note-like name, and nothing else', () => {
    const yes = [
      'Algorithms/Notes/Adjacency lists.md',
      'My Notes/week 3.txt',
      'journal/monday.md',
      'HCI/reflection week 2.md',
    ]
    const no = [
      'Algorithms/Lectures/Lecture 9 — Dijkstra.pdf', // not a text file
      'Algorithms/Notes/BFS_shortest_paths.pdf',
      'Biology/Readings/Keynotes.md', // "notes" inside another word
      'Notebooks/plan.md',
      'README.md',
    ]
    for (const path of yes) expect(looksLikePersonalNote(wf(path)), path).toBe(true)
    for (const path of no) expect(looksLikePersonalNote(wf(path)), path).toBe(false)
  })
  it('lists unmarked look-alikes from the view only', async () => {
    const { files, index } = await open(courseDataset)
    const off = suggestNotes(view(index, files, false))
    expect(off.length).toBeGreaterThan(0)
    expect(off.every((f) => !f.note && ['md', 'txt'].includes(splitPath(f.path).ext))).toBe(true)
    const hidden = new Set(privatePaths(index))
    expect(suggestNotes(view(index, files, true)).some((f) => hidden.has(f.path))).toBe(false)
  })
})
