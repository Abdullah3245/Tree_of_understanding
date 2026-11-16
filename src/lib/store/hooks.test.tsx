import { act, render, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_PREFERENCES, EMPTY_LOCAL } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import {
  useCanUndo,
  useConceptFiles,
  useFileCount,
  useHistoryShortcuts,
  useMapStats,
  useRecentFiles,
  useView,
} from '@/lib/store/hooks'
import { T0, scanFiles, starter } from '@/test/fixtures'

const BFS_NOTE = 'Algorithms/Notes/BFS_shortest_paths.pdf'
const s = () => useAppStore.getState()

beforeEach(() => {
  act(() =>
    s().hydrate({
      source: { id: 'sample', kind: 'sample', name: 'Sample workspace' },
      index: starter(),
      scan: { files: scanFiles(), scannedAt: T0, durationMs: 3, truncated: false },
      local: EMPTY_LOCAL,
      prefs: DEFAULT_PREFERENCES,
      connection: 'connected',
    }),
  )
})

describe('store hooks', () => {
  it('useConceptFiles re-renders for its own concept only', () => {
    let renders = 0
    const { result } = renderHook(() => {
      renders++
      return useConceptFiles('c_dijkstra')
    })
    expect(result.current).toEqual([])
    const before = renders
    act(() => s().toggleFileStar('Inbox/HW3_solutions.pdf')) // a file of no concept
    act(() => s().moveConcept('c_graph', 10, 10))
    expect(renders).toBe(before)
    act(() => void s().linkFile(BFS_NOTE, 'c_dijkstra'))
    expect(result.current.map((f) => f.path)).toEqual([BFS_NOTE])
    expect(renders).toBe(before + 1)
  })
  it('Demo mode reaches every hook in the same render', () => {
    const { result } = renderHook(() => ({
      name: useView().displayName,
      bfs: useFileCount('c_bfs'),
      stats: useMapStats('m_algorithms'),
      recent: useRecentFiles(),
    }))
    act(() => s().recordOpened('Algorithms/Notes/Private diary.md'))
    expect(result.current).toMatchObject({ name: 'Jimmy Chen', bfs: 2, stats: { files: 2 } })
    expect(result.current.recent).toHaveLength(1)
    act(() => s().setDemoMode(true))
    expect(result.current).toMatchObject({ name: 'Demo Student', bfs: 1, stats: { files: 1 }, recent: [] })
  })
  it('⌘Z undoes, ⇧⌘Z redoes, and text fields keep their own undo', () => {
    function Shell() {
      useHistoryShortcuts()
      return <input aria-label="name" />
    }
    const { getByLabelText } = render(<Shell />)
    const { result } = renderHook(() => useCanUndo())
    act(() => void s().linkFile(BFS_NOTE, 'c_dijkstra'))
    expect(result.current).toBe(true)
    const press = (target: EventTarget, init: KeyboardEventInit) =>
      act(
        () =>
          void target.dispatchEvent(
            new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init }),
          ),
      )
    press(getByLabelText('name'), { key: 'z', metaKey: true })
    expect(s().past).toHaveLength(1) // ignored inside the input
    press(document.body, { key: 'z', metaKey: true })
    expect(s().past).toHaveLength(0)
    expect(result.current).toBe(false)
    press(document.body, { key: 'z', metaKey: true, shiftKey: true })
    expect(s().index.files[BFS_NOTE]!.links).toHaveLength(3)
    press(document.body, { key: 'z', ctrlKey: true })
    press(document.body, { key: 'y', ctrlKey: true })
    expect(s().index.files[BFS_NOTE]!.links).toHaveLength(3)
  })
})
