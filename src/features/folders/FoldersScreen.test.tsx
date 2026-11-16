import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FoldersScreen } from '@/features/folders'
import { hydrateCourse } from '@/features/folders/test-utils'
import { TOU_DRAG_MIME } from '@/lib/fs/drop'
import { BFS_NOTE_PATH } from '@/lib/sample/datasets/course'
import { selectView, useAppStore } from '@/lib/store'

// The drop handler resolves paths through the workspace provider; with in-workspace paths it touches nothing else.
vi.mock('@/lib/persist', () => ({
  workspace: { provider: () => ({}), resetWorkspace: () => undefined, openFile: async () => 'opened' },
}))

const MAP = 'm_algorithms'

function Probe() {
  const loc = useLocation()
  return <output data-testid="location">{loc.pathname + loc.search}</output>
}
function renderFolders(search = '?view=folders') {
  return render(
    <MemoryRouter initialEntries={[`/map/${MAP}${search}`]}>
      <Routes>
        <Route
          path="/map/:mapId"
          element={
            <>
              <FoldersScreen mapId={MAP} />
              <Probe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}
const rowsOf = (kind: 'folder' | 'file') =>
  Array.from(document.querySelectorAll<HTMLElement>(`[data-row-kind="${kind}"]`))
function dataTransfer(paths: string[]) {
  return {
    types: [TOU_DRAG_MIME],
    getData: (t: string) => (t === TOU_DRAG_MIME ? JSON.stringify(paths) : ''),
    setData: () => undefined,
    items: [],
    files: [],
    dropEffect: 'none',
    effectAllowed: 'all',
  }
}

beforeEach(async () => {
  // jsdom has no layout: give the scroller a tall box so the virtual list renders every row of the sample map.
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(6000)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1000)
  Element.prototype.scrollIntoView ??= () => undefined // Radix Select scrolls the checked option into view
  await hydrateCourse(useAppStore)
})
afterEach(() => {
  vi.restoreAllMocks()
})

describe('FoldersScreen', () => {
  it('D18: toolbar, folder rows and file rows agree with the map stats', () => {
    renderFolders()
    const stats = selectView(useAppStore.getState()).statsByMap.get(MAP)!
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Algorithms / Folders')
    const sentence = `${stats.files} files in this map · in ${stats.links} places`
    expect(screen.getByTestId('folders-total')).toHaveTextContent(sentence)
    expect(screen.getByTestId('folders-total-live')).toHaveTextContent(sentence)
    expect(rowsOf('folder')).toHaveLength(stats.concepts)
    expect(rowsOf('file')).toHaveLength(stats.links)
    expect(new Set(rowsOf('file').map((r) => r.dataset.path)).size).toBe(stats.files)
    // each folder's pill equals its node's file count
    const counts = selectView(useAppStore.getState()).fileCountByConcept
    for (const row of rowsOf('folder'))
      expect(row.getAttribute('aria-label')).toContain(`${counts.get(row.dataset.conceptId!)} file`)
  })

  it('D18 holds in Demo mode: private files leave the rows and the totals in the same render', async () => {
    renderFolders()
    const before = selectView(useAppStore.getState()).statsByMap.get(MAP)!
    act(() => useAppStore.getState().setPrefs({ demoMode: true }))
    const stats = selectView(useAppStore.getState()).statsByMap.get(MAP)!
    expect(stats.files).toBeLessThan(before.files) // the sample marks some Algorithms files private
    const sentence = `${stats.files} files in this map · in ${stats.links} places`
    expect(screen.getByTestId('folders-total-live')).toHaveTextContent(sentence)
    await waitFor(() => expect(screen.getByTestId('folders-total')).toHaveTextContent(sentence))
    expect(rowsOf('file')).toHaveLength(stats.links)
    expect(new Set(rowsOf('file').map((r) => r.dataset.path)).size).toBe(stats.files)
  })

  it('shows a linked file under every concept and reacts to a new link at once (R12)', () => {
    renderFolders()
    const before = rowsOf('file').filter((r) => r.dataset.path === BFS_NOTE_PATH).length
    act(() => {
      useAppStore.getState().linkFile(BFS_NOTE_PATH, 'c_dijkstra', 'related to')
      useAppStore.getState().markLinked([BFS_NOTE_PATH], 'c_dijkstra')
    })
    const after = rowsOf('file').filter((r) => r.dataset.path === BFS_NOTE_PATH)
    expect(after).toHaveLength(before + 1)
    expect(after.every((r) => within(r).getByText(`${before + 1} concepts`))).toBe(true)
    const fresh = after.find((r) => r.dataset.conceptId === 'c_dijkstra')!
    expect(fresh).toHaveAttribute('data-new', 'true')
    expect(within(fresh).getByText('New')).toBeInTheDocument()
  })

  it('collapses and expands a folder with its chevron and the keyboard', () => {
    renderFolders()
    fireEvent.click(screen.getByRole('button', { name: 'Collapse BFS folder' }))
    expect(rowsOf('folder').some((r) => r.dataset.conceptId === 'c_shortest')).toBe(false)
    const bfs = rowsOf('folder').find((r) => r.dataset.conceptId === 'c_bfs')!
    expect(bfs).toHaveAttribute('aria-expanded', 'false')
    fireEvent.keyDown(bfs, { key: 'ArrowRight' })
    expect(rowsOf('folder').some((r) => r.dataset.conceptId === 'c_shortest')).toBe(true)
    fireEvent.keyDown(
      rowsOf('folder').find((r) => r.dataset.conceptId === 'c_bfs')!,
      { key: 'Enter' },
    )
    expect(screen.getByRole('button', { name: 'Expand BFS folder' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Expand all' }))
    expect(screen.getByRole('button', { name: 'Collapse all' })).toBeInTheDocument()
  })

  it('is a tree with one tabbable row and tree semantics', () => {
    renderFolders()
    const tree = screen.getByRole('tree', { name: 'Algorithms concept folders' })
    const items = within(tree).getAllByRole('treeitem')
    expect(items.filter((i) => i.tabIndex === 0)).toHaveLength(1)
    const bfs = rowsOf('folder').find((r) => r.dataset.conceptId === 'c_bfs')!
    expect(bfs).toHaveAttribute('aria-level')
    expect(bfs).toHaveAttribute('aria-posinset')
    expect(bfs).toHaveAttribute('aria-setsize')
  })

  it('R8: keeps only the visible rows in the DOM, and the tree keeps a tab stop after scrolling', async () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(480)
    renderFolders()
    const stats = selectView(useAppStore.getState()).statsByMap.get(MAP)!
    const total = 1 + stats.concepts + stats.links // root + folders + file rows (no empty leaves in the sample)
    const mounted = () => document.querySelectorAll('[data-row-kind]').length
    expect(mounted()).toBeGreaterThan(0)
    expect(mounted()).toBeLessThan(total)
    const tabStops = () =>
      within(screen.getByRole('tree'))
        .getAllByRole('treeitem')
        .filter((i) => i.tabIndex === 0)
    expect(tabStops()).toHaveLength(1)
    // scroll the first (active) row out of the window: another rendered row takes the tab stop
    const scroller = screen.getByTestId('folders-scroller')
    await act(async () => {
      scroller.scrollTop = 1200
      fireEvent.scroll(scroller)
      await new Promise((r) => setTimeout(r, 20))
    })
    expect(document.querySelector('[data-row-index="0"]')).toBeNull()
    expect(tabStops()).toHaveLength(1)
  })

  it('opens a file in the side panel without leaving Folders', () => {
    renderFolders()
    const row = rowsOf('file').find((r) => r.dataset.path === BFS_NOTE_PATH)!
    fireEvent.click(row)
    expect(screen.getByTestId('location').textContent).toContain('view=folders')
    expect(screen.getByTestId('location').textContent).toContain(`file=${encodeURIComponent(BFS_NOTE_PATH)}`)
    expect(screen.getByRole('complementary', { name: 'File details' })).toBeInTheDocument()
    expect(useAppStore.getState().local.recent[0]?.path).toBe(BFS_NOTE_PATH)
  })

  it('filters by type and shows the filtered totals', async () => {
    renderFolders()
    const all = rowsOf('file').length
    act(() => {
      fireEvent.click(screen.getByRole('combobox', { name: 'Filter folder files by type' }))
    })
    fireEvent.click(await screen.findByRole('option', { name: 'Markdown notes' }))
    const md = rowsOf('file')
    expect(md.length).toBeGreaterThan(0)
    expect(md.length).toBeLessThan(all)
    const distinct = new Set(md.map((r) => r.dataset.path)).size
    const sentence = `${distinct} file${distinct === 1 ? ' matches' : 's match'} your filters · in ${md.length} place`
    expect(screen.getByTestId('folders-total-live')).toHaveTextContent(sentence)
    await waitFor(() => expect(screen.getByTestId('folders-total')).toHaveTextContent(sentence))
  })

  it('R7b: a file dropped on a folder highlights it and opens the relationship popover for that concept', async () => {
    renderFolders()
    const greedy = rowsOf('folder').find((r) => r.dataset.conceptId === 'c_greedy')!
    fireEvent.dragOver(greedy, { dataTransfer: dataTransfer([BFS_NOTE_PATH]) })
    expect(rowsOf('folder').find((r) => r.dataset.conceptId === 'c_greedy')).toHaveAttribute(
      'data-drop-target',
      'true',
    )
    expect(screen.getByText('Link here')).toBeInTheDocument()
    await act(async () => {
      fireEvent.drop(greedy, { dataTransfer: dataTransfer([BFS_NOTE_PATH]), clientX: 200, clientY: 300 })
      await Promise.resolve()
      await Promise.resolve()
    })
    const pending = useAppStore.getState().pendingLink
    expect(pending?.conceptId).toBe('c_greedy')
    expect(pending?.files).toEqual([{ status: 'inside', path: BFS_NOTE_PATH }])
    expect(pending?.anchor).not.toBeNull()
    expect(useAppStore.getState().dropTarget).toBeNull()
  })

  it('a drop on a folder the file is already in says so instead of opening the popover', async () => {
    renderFolders()
    const bfs = rowsOf('folder').find((r) => r.dataset.conceptId === 'c_bfs')!
    await act(async () => {
      fireEvent.drop(bfs, { dataTransfer: dataTransfer([BFS_NOTE_PATH]) })
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(useAppStore.getState().pendingLink).toBeNull()
    expect(useAppStore.getState().toasts.at(-1)?.message).toBe(
      'This file is already connected to that concept.',
    )
  })

  it('shows a clear state for a map that no longer exists', () => {
    render(
      <MemoryRouter>
        <FoldersScreen mapId="m_gone" />
      </MemoryRouter>,
    )
    expect(screen.getByText('This map no longer exists.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go home' })).toHaveAttribute('href', '/')
  })
})
