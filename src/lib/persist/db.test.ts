import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFERENCES, EMPTY_LOCAL } from '@/lib/model/types'
import { cache, loadBoot } from '@/lib/persist/db'
import { T0, scanFiles, starter } from '@/test/fixtures'

describe('IndexedDB cache', () => {
  it('boot round trip in one read', async () => {
    expect(await loadBoot()).toMatchObject({ prefs: undefined, active: undefined, workspace: undefined })
    await cache.putPrefs({ ...DEFAULT_PREFERENCES, demoMode: true })
    await cache.setActive('folder')
    await cache.putWorkspace({
      id: 'folder',
      source: { id: 'folder', kind: 'folder', name: 'School' },
      touStamp: { size: 10, modified: T0 },
      anchor: T0,
      openedAt: T0,
    })
    await cache.putIndex('folder', starter(), true)
    await cache.putScan('folder', { files: scanFiles(), scannedAt: T0, durationMs: 35, truncated: false })
    await cache.putLocal('folder', { ...EMPTY_LOCAL, recent: [{ path: 'a.pdf', openedAt: T0 }] })
    const boot = await loadBoot()
    expect(boot.active).toBe('folder')
    expect(boot.prefs?.demoMode).toBe(true)
    expect(boot.workspace?.source.name).toBe('School')
    expect(boot.index).toMatchObject({ dirty: true })
    expect(boot.index?.index.files['Algorithms/Notes/BFS_shortest_paths.pdf']?.links).toHaveLength(2)
    expect(boot.scan?.files).toHaveLength(4)
    expect(boot.local?.recent[0]?.path).toBe('a.pdf')
  })
  it('text cache: bulk put, move on rename, per-workspace clear', async () => {
    await cache.putTexts([
      {
        ws: 'folder',
        path: 'a.pdf',
        size: 1,
        modified: 1,
        extractor: 1,
        text: 'priority queue',
        extractedAt: T0,
      },
      { ws: 'folder', path: 'b.md', size: 2, modified: 2, extractor: 1, text: 'bfs', extractedAt: T0 },
      { ws: 'sample', path: 'a.pdf', size: 1, modified: 1, extractor: 1, text: 'sample', extractedAt: T0 },
    ])
    await cache.moveText('folder', 'a.pdf', 'renamed.pdf')
    expect((await cache.getTexts('folder')).map((t) => t.path).sort()).toEqual(['b.md', 'renamed.pdf'])
    expect((await cache.getText('folder', 'renamed.pdf'))?.text).toBe('priority queue')
    await cache.clearWorkspace('folder')
    expect(await cache.getTexts('folder')).toEqual([])
    expect(await cache.getIndex('folder')).toBeUndefined()
    expect((await cache.getTexts('sample')).length).toBe(1)
  })
})
