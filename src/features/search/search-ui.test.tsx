import { StrictMode, useState } from 'react'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useShellStore } from '@/app/shellStore'
import { hydrateCourse } from '@/features/folders/test-utils'
import { CommandPalette, FilterChips, LibrarySearchBar } from '@/features/search'
import { EMPTY } from '@/lib/copy'
import { useSearchStore } from '@/lib/search'
import { useAppStore } from '@/lib/store'

vi.mock('@/lib/persist', () => ({
  workspace: { provider: () => ({}), openFile: vi.fn(async () => 'opened'), reconnect: vi.fn() },
}))

function Probe() {
  const loc = useLocation()
  return <output data-testid="location">{loc.pathname + loc.search}</output>
}
const location = () => screen.getByTestId('location').textContent

function renderPalette() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route
          path="*"
          element={
            <>
              <CommandPalette />
              <Probe />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  )
}

function Bar({ initial = '' }: { initial?: string }) {
  const [q, setQ] = useState(initial)
  return (
    <>
      <LibrarySearchBar value={q} onValueChange={setQ} resultCount={7} />
      <output data-testid="query">{q}</output>
    </>
  )
}
const query = () => screen.getByTestId('query').textContent

beforeEach(async () => {
  Element.prototype.scrollIntoView ??= () => undefined
  useShellStore.setState({ paletteOpen: false, filtersOpen: false, dialog: null })
  await hydrateCourse(useAppStore)
})
afterEach(() => vi.restoreAllMocks())

describe('CommandPalette', () => {
  it('opens from the shell store with an empty combobox and the actions', () => {
    useShellStore.setState({ paletteOpen: true })
    renderPalette()
    const input = screen.getByRole('combobox', { name: 'Search concepts and files' })
    expect(input).toHaveFocus()
    expect(screen.getByRole('option', { name: /All files/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Turn Demo mode on/ })).toBeInTheDocument()
  })

  it('lists concepts and files, moves with the arrow keys and searches all files on Enter', async () => {
    useShellStore.setState({ paletteOpen: true })
    renderPalette()
    const input = screen.getByRole('combobox')
    fireEvent.change(input, { target: { value: 'dijkstra' } })
    await waitFor(() => expect(screen.getByRole('group', { name: 'Concepts' })).toBeInTheDocument())
    const first = screen.getByRole('option', { name: /Search all files for “dijkstra”/ })
    expect(first).toHaveAttribute('aria-selected', 'true')
    expect(input).toHaveAttribute('aria-activedescendant', first.id)
    expect(
      within(screen.getByRole('group', { name: 'Files' })).getAllByRole('option').length,
    ).toBeGreaterThan(0)

    fireEvent.keyDown(input, { key: 'ArrowDown' })
    expect(input.getAttribute('aria-activedescendant')).not.toBe(first.id)
    fireEvent.keyDown(input, { key: 'Home' })
    expect(input).toHaveAttribute('aria-activedescendant', first.id)

    fireEvent.keyDown(input, { key: 'Enter' })
    expect(location()).toBe('/library/all?q=dijkstra')
    expect(useShellStore.getState().paletteOpen).toBe(false)
  })

  it('opens a concept on its map', async () => {
    useShellStore.setState({ paletteOpen: true })
    renderPalette()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'dijkstra' } })
    const concepts = await screen.findByRole('group', { name: 'Concepts' })
    fireEvent.click(within(concepts).getAllByRole('option')[0]!)
    expect(location()).toMatch(/^\/map\/m_algorithms\?concept=/)
  })

  it('runs the Demo mode command', () => {
    useShellStore.setState({ paletteOpen: true })
    renderPalette()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'demo' } })
    // only a command matches: no "nothing found" block, a quiet note instead, and the command counts as a result
    expect(screen.queryByText(EMPTY.quickFind.body)).toBeNull()
    expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull()
    expect(screen.getByText('No concepts or files match “demo”.')).toBeInTheDocument()
    expect(screen.getByText('1 result')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', { name: /Turn Demo mode on/ }))
    expect(useAppStore.getState().prefs.demoMode).toBe(true)
    act(() => useAppStore.getState().setDemoMode(false))
  })

  it('shows the empty state with Clear search', () => {
    useShellStore.setState({ paletteOpen: true })
    renderPalette()
    const input = screen.getByRole('combobox')
    fireEvent.change(input, { target: { value: 'qqqzzzxv' } })
    expect(screen.getByText(EMPTY.quickFind.body)).toBeInTheDocument()
    // the "Search all files" row stays first and active (60 §6.5), and the listbox holds options only
    const first = screen.getByRole('option', { name: /Search all files for “qqqzzzxv”/ })
    expect(input).toHaveAttribute('aria-activedescendant', first.id)
    expect(within(screen.getByRole('listbox')).queryByRole('button')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(input).toHaveValue('')
  })
})

describe('LibrarySearchBar and the filters', () => {
  it('rewrites the query from the popover and counts the filters on the button', async () => {
    render(<Bar />)
    fireEvent.click(screen.getByRole('button', { name: 'Open search filters' }))
    const dialog = await screen.findByRole('dialog', { name: 'Search filters' })
    expect(within(dialog).getByText('Find your material')).toBeInTheDocument()
    for (const label of ['File type', 'Map', 'Concept', 'Connections', 'Modified', 'Relationship'])
      expect(within(dialog).getByText(label)).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: 'PDF' }))
    expect(query()).toBe('type:pdf')
    fireEvent.click(within(dialog).getByRole('button', { name: 'Word' }))
    expect(query()).toBe('type:pdf,docx')
    fireEvent.click(within(dialog).getByRole('switch', { name: 'Starred only' }))
    expect(query()).toBe('type:pdf,docx is:starred')
    expect(screen.getByRole('button', { name: 'Open search filters (2 active)' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Show 7 files' })).toBeInTheDocument()

    fireEvent.click(within(dialog).getByRole('button', { name: 'Reset all' }))
    expect(query()).toBe('')
  })

  it('keeps the free text when filters change', () => {
    render(<Bar initial="queue is:unlinked" />)
    expect(screen.getByRole('button', { name: 'Remove filter Not yet linked' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Remove filter Not yet linked' }))
    expect(query()).toBe('queue')
  })

  it('reports the index on the search field (plan 80 §4.3 data-index-state)', () => {
    const before = useSearchStore.getState()
    act(() => useSearchStore.setState({ phase: 'indexing' }))
    render(<Bar />)
    const field = screen.getByRole('searchbox', { name: 'Search files' })
    expect(field).toHaveAttribute('data-index-state', 'indexing')
    act(() => useSearchStore.setState({ phase: 'ready' }))
    expect(field).toHaveAttribute('data-index-state', 'ready')
    act(() => useSearchStore.setState({ phase: before.phase }))
  })

  it('opens from the topbar through the shell store', async () => {
    render(<Bar />)
    act(() => useShellStore.getState().setFiltersOpen(true))
    expect(await screen.findByRole('dialog', { name: 'Search filters' })).toBeInTheDocument()
  })

  it('stays open under StrictMode when the topbar opened it before the Library mounted', async () => {
    useShellStore.setState({ filtersOpen: true })
    render(
      <StrictMode>
        <Bar />
      </StrictMode>,
    )
    await act(() => new Promise((r) => setTimeout(r, 10)))
    expect(useShellStore.getState().filtersOpen).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Search filters' })).toBeInTheDocument()
  })

  it('clears the open flag when the Library goes away', async () => {
    useShellStore.setState({ filtersOpen: true })
    const { unmount } = render(<Bar />)
    unmount()
    await act(() => new Promise((r) => setTimeout(r, 10)))
    expect(useShellStore.getState().filtersOpen).toBe(false)
  })
})

describe('FilterChips', () => {
  it('labels chips in plain words and flags a filter that matches nothing', () => {
    const onChange = vi.fn()
    render(
      <MemoryRouter>
        <FilterChips query="type:pdf -concept:Dijkstra map:Nowhere" onQueryChange={onChange} />
      </MemoryRouter>,
    )
    const list = screen.getByRole('list', { name: 'Active filters' })
    expect(within(list).getByText('File type: PDF')).toBeInTheDocument()
    expect(within(list).getByText('Not concept: Dijkstra')).toBeInTheDocument()
    expect(within(list).getByText('Map: Nowhere (no match)')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(onChange).toHaveBeenCalledWith('')
  })
})
