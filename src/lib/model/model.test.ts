import { describe, expect, it } from 'vitest'
import { newId } from '@/lib/model/ids'
import { comparePaths, kindFromExt, normalizePath, splitPath } from '@/lib/model/paths'
import { edgeSentence, isStandardLabel } from '@/lib/model/relations'
import { AUTO_LOCK_MINUTES, WHEEL_MODES, sanitizePreferences } from '@/lib/model/prefs'
import { DEFAULT_PREFERENCES } from '@/lib/model/types'
import { emptyIndex, parseTou, sanitizeIndex, serializeIndex } from '@/lib/model/validate'
import { starter } from '@/test/fixtures'

describe('relations', () => {
  it('reads an edge from the arrowhead concept back to its parent', () => {
    const names: Record<string, string> = { c_shortest: 'Shortest Paths', c_dijkstra: 'Dijkstra' }
    const edge = { from: 'c_shortest', to: 'c_dijkstra', label: 'example of' }
    expect(edgeSentence(edge, (id) => names[id]!)).toBe('Dijkstra — example of — Shortest Paths')
    expect(isStandardLabel('used for')).toBe(true)
    expect(isStandardLabel('extends the idea of')).toBe(false)
  })
})

describe('paths', () => {
  it('normalises', () => {
    expect(normalizePath('\\Algorithms\\Notes//./a.pdf')).toBe('Algorithms/Notes/a.pdf')
    expect(normalizePath('/x/')).toBe('x')
    expect(normalizePath('café.md')).toBe('café.md')
    expect(() => normalizePath('a/../../etc')).toThrow()
  })
  it('splits and classifies', () => {
    expect(splitPath('A/B/Lecture 7.final.PDF')).toEqual({
      dir: 'A/B',
      name: 'Lecture 7.final.PDF',
      base: 'Lecture 7.final',
      ext: 'pdf',
    })
    expect(splitPath('.gitignore').ext).toBe('')
    expect(['pdf', 'MD', 'pptx', 'docx', 'png', 'jpeg', 'zip'].map(kindFromExt)).toEqual([
      'pdf',
      'markdown',
      'pptx',
      'docx',
      'image',
      'image',
      'other',
    ])
    expect(['b', 'A', 'a'].sort(comparePaths)).toEqual(['A', 'a', 'b'])
  })
  it('ids are unique and well-formed', () => {
    const ids = new Set(Array.from({ length: 2000 }, () => newId('c')))
    expect(ids.size).toBe(2000)
    expect([...ids][0]).toMatch(/^c_[0-9a-z]{10}$/)
  })
})

describe('tou parse / sanitize / serialize', () => {
  it('round-trips byte-identically with canonical key order', () => {
    const text = serializeIndex(starter())
    const r = parseTou(text)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.repairs).toEqual([])
    expect(serializeIndex(r.index)).toBe(text)
    expect(text.endsWith('}\n')).toBe(true)
    expect(Object.keys(JSON.parse(text))).toEqual([
      'format',
      'version',
      'workspaceName',
      'createdAt',
      'updatedAt',
      'maps',
      'concepts',
      'edges',
      'units',
      'files',
    ])
  })
  it('rejects junk, foreign JSON and newer versions', () => {
    expect(parseTou('{nope')).toMatchObject({ ok: false, reason: 'not-json' })
    expect(parseTou('{"hello":1}')).toMatchObject({ ok: false, reason: 'not-tou' })
    expect(parseTou(JSON.stringify({ ...starter(), version: 2 }))).toMatchObject({
      ok: false,
      reason: 'newer-version',
    })
  })
  it('repairs instead of failing', () => {
    const doc = JSON.parse(serializeIndex(starter()))
    doc.concepts.push(
      { id: 'c_orphan', mapId: 'm_nope', name: 'x' },
      { id: 'c_bfs', mapId: 'm_algorithms', name: 'dup' },
    )
    doc.edges.push(
      { id: 'e_self', mapId: 'm_algorithms', from: 'c_bfs', to: 'c_bfs', label: 'x' },
      { id: 'e_dup', mapId: 'm_algorithms', from: 'c_bfs', to: 'c_graph', label: 'x' },
      { id: 'e_cross', mapId: 'm_algorithms', from: 'c_bfs', to: 'c_cell', label: 'x' },
    )
    doc.files['Algorithms\\Notes\\BFS_shortest_paths.pdf'] = {
      size: 1,
      modified: 1,
      links: [
        { conceptId: 'c_dijkstra', label: '  used   for ' },
        { conceptId: 'c_gone', label: 'x' },
      ],
    }
    doc.files['empty.pdf'] = { size: 1, modified: 1, links: [], starred: false }
    doc.maps[0].name = 42
    const { index, repairs } = sanitizeIndex(doc)
    expect(index.concepts.map((c) => c.id)).toEqual([
      'c_graph',
      'c_bfs',
      'c_shortest',
      'c_dijkstra',
      'c_cell',
    ])
    expect(index.edges.map((e) => e.id)).toEqual(['e_1', 'e_2', 'e_3'])
    expect(
      index.files['Algorithms/Notes/BFS_shortest_paths.pdf']!.links.map((l) => [l.conceptId, l.label]),
    ).toEqual([
      ['c_bfs', 'related to'],
      ['c_shortest', 'example of'],
      ['c_dijkstra', 'used for'],
    ])
    expect(index.files['empty.pdf']).toBeUndefined()
    expect(index.maps[0]!.name).toBe('Untitled map')
    expect(repairs.length).toBeGreaterThanOrEqual(6)
  })
  it('empty index is valid', () => {
    expect(parseTou(serializeIndex(emptyIndex('X')))).toMatchObject({ ok: true })
  })
})

describe('preferences read back from IndexedDB (D12)', () => {
  it('a first visit gets the defaults, including the D12 fields', () => {
    expect(sanitizePreferences(undefined)).toEqual(DEFAULT_PREFERENCES)
    expect(DEFAULT_PREFERENCES).toMatchObject({
      wheelMode: 'auto',
      autoLockMinutes: 5,
      sampleBannerDismissed: false,
    })
    expect(sanitizePreferences(undefined).panelSizes).not.toBe(DEFAULT_PREFERENCES.panelSizes)
  })
  it('a record from before D12 keeps its values and gains the new fields', () => {
    const old = { version: 1, studentName: 'Ana Ruiz', demoMode: true, focusDepth: 2, helpSeen: true }
    expect(sanitizePreferences(old)).toEqual({
      ...DEFAULT_PREFERENCES,
      studentName: 'Ana Ruiz',
      demoMode: true,
      focusDepth: 2,
      helpSeen: true,
    })
  })
  it('wrong types and unknown enum values fall back to the default; sizes are clamped', () => {
    const p = sanitizePreferences({
      studentName: '   ',
      demoMode: 'yes',
      wheelMode: 'mouse',
      autoLockMinutes: '5',
      focusDepth: 3,
      panelSizes: { sidebar: 9999, detail: 'wide' },
      lastRoute: 'https://example.com',
      sampleBannerDismissed: 1,
      passcode: { algo: 'MD5', iterations: 1, salt: 'a', hash: 'b' },
      locked: true,
    })
    expect(p).toEqual({ ...DEFAULT_PREFERENCES, panelSizes: { sidebar: 400, detail: 380 } })
  })
  it('an empty stored name means "not chosen yet" and stays empty', () => {
    expect(sanitizePreferences({ studentName: '' }).studentName).toBe('')
  })
  it('keeps a valid passcode and its lock; drops a lock that has no passcode', () => {
    const passcode = {
      algo: 'PBKDF2-SHA-256',
      iterations: 210_000,
      salt: 'c2FsdA==',
      hash: 'aGFzaA==',
    } as const
    expect(sanitizePreferences({ passcode, locked: true })).toMatchObject({ passcode, locked: true })
    expect(sanitizePreferences({ passcode: null, locked: true }).locked).toBe(false)
    for (const minutes of AUTO_LOCK_MINUTES)
      expect(sanitizePreferences({ autoLockMinutes: minutes }).autoLockMinutes).toBe(minutes)
    for (const mode of WHEEL_MODES) expect(sanitizePreferences({ wheelMode: mode }).wheelMode).toBe(mode)
  })
})
