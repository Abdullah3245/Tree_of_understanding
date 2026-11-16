import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useShellStore } from '@/app/shellStore'
import { hydrateCourse } from '@/features/folders/test-utils'
import { LibraryScreen } from '@/features/library'
import { fileMeta } from '@/features/library/rows'
import { EMPTY } from '@/lib/copy'
import { workspace } from '@/lib/persist'
import { selectView, useAppStore } from '@/lib/store'
import { actions } from '@/lib/store/hooks'

vi.mock('@/lib/persist', () => ({
  workspace: { provider: () => ({}), openFile: vi.fn(async () => 'opened'), reconnect: vi.fn() },
}))

function Probe() {
  const loc = useLocation()
  return <output data-testid="location">{loc.pathname + loc.search}</output>
}
const location = () => screen.getByTestId('location').textContent ?? ''

function renderLibrary(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route
          path="/library/:scope"
          element={
            <>
              <LibraryScreen />
              <Probe />
            </>
          }
        />
        <Route path="*" element={<Probe />} />
      </Routes>
    </MemoryRouter>,
  )
}
const view = () => selectView(useAppStore.getState())
const heading = () => screen.getByRole('heading', { level: 1 })

beforeEach(async () => {
  // jsdom has no layout: a tall scroller lets the virtual table render every row of the sample course.
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(8000)
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1200)
  Element.prototype.scrollIntoView ??= () => undefined
  useShellStore.setState({ paletteOpen: false, filtersOpen: false, dialog: null })
  await hydrateCourse(useAppStore)
})
afterEach(() => vi.restoreAllMocks())

describe('LibraryScreen', () => {
  it('lists every file in a virtual table with the D20 meta line and Open button', async () => {
    renderLibrary('/library/all')
    expect(heading()).toHaveTextContent('All files')
    expect(screen.getByText(/Search by idea, by name or by the words inside\./)).toBeInTheDocument()
    const table = screen.getByRole('table', { name: 'Files' })
    const files = view().files
    expect(screen.getByText(`${files.length} files`)).toBeInTheDocument()
    expect(Number(table.getAttribute('aria-rowcount'))).toBeGreaterThan(files.length) // + header + date groups

    const newest = [...files].sort((a, b) => b.modified - a.modified)[0]!
    const open = await screen.findByRole('button', { name: `Open ${newest.name} in a new tab` })
    expect(screen.getAllByText(fileMeta(newest)).length).toBeGreaterThan(0)
    expect(fileMeta(newest)).toMatch(/^[A-Za-z]+ · [\d.]+ (B|kB|MB) · .+$/)
    fireEvent.click(open)
    expect(workspace.openFile).toHaveBeenCalledWith(newest.path)
  })

  it('reads the query from ?q= and sorts by best match', () => {
    renderLibrary('/library/all?q=dijkstra')
    expect(heading()).toHaveTextContent('All files') // the heading names the place; the query lives in the lede
    expect(screen.getByText(/matching “dijkstra”/)).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'Sort files' })).toHaveTextContent('Best match')
    expect(screen.getByRole('searchbox', { name: 'Search files' })).toHaveValue('dijkstra')
  })

  it('writes typing back to the URL', () => {
    renderLibrary('/library/all')
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search files' }), {
      target: { value: 'type:pdf' },
    })
    expect(location()).toBe('/library/all?q=type%3Apdf')
    expect(screen.getByText('File type: PDF')).toBeInTheDocument()
    expect(screen.getByText(/match the filters below\./)).toBeInTheDocument() // filters only: no raw query echoed
  })

  it('opens the file drawer from a row and closes it again', async () => {
    renderLibrary('/library/all')
    const file = [...view().files].sort((a, b) => b.modified - a.modified)[0]!
    fireEvent.click(await screen.findByRole('button', { name: file.name }))
    await waitFor(() => expect(new URLSearchParams(location().split('?')[1]).get('file')).toBe(file.path))
    expect(screen.getByRole('complementary', { name: 'File details' })).toBeInTheDocument()
    expect(useAppStore.getState().local.recent[0]?.path).toBe(file.path)
    fireEvent.keyDown(screen.getByRole('complementary', { name: 'File details' }), { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('complementary', { name: 'File details' })).toBeNull())
  })

  it('shows the unlinked inbox with suggestions, selection and the bulk bar', async () => {
    renderLibrary('/library/unlinked')
    expect(heading()).toHaveTextContent('Unlinked files')
    expect(screen.getByRole('columnheader', { name: 'Suggested' })).toBeInTheDocument()
    const unlinked = view().unlinked
    fireEvent.click(screen.getByRole('checkbox', { name: 'Select all files' }))
    const bar = await screen.findByRole('region', { name: 'Selected files' })
    expect(within(bar).getByText(`${unlinked.length} selected`)).toBeInTheDocument()
    expect(within(bar).getByRole('button', { name: `Link ${unlinked.length} files` })).toBeDisabled()
    fireEvent.click(within(bar).getByRole('button', { name: 'Clear selection' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Selected files' })).toBeNull())
  })

  it('marks the selected inbox files private in one step (plan 50 §8)', async () => {
    renderLibrary('/library/unlinked')
    const first = view().unlinked[0]!
    fireEvent.click(screen.getByRole('checkbox', { name: `Select ${first.name}` }))
    const bar = await screen.findByRole('region', { name: 'Selected files' })
    fireEvent.click(within(bar).getByRole('button', { name: 'Mark private' }))
    expect(useAppStore.getState().index.files[first.path]?.private).toBe(true)
    act(() => useAppStore.getState().undo())
    expect(useAppStore.getState().index.files[first.path]?.private).toBeFalsy()
  })

  it('explains an empty result and offers to remove the filters', () => {
    renderLibrary('/library/all?q=qqqzzzxv%20type%3Apdf')
    expect(screen.getByText(EMPTY.library.title)).toBeInTheDocument()
    expect(screen.getByText(/A filter is narrowing this search/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /remove the filters/ }))
    expect(location()).toBe('/library/all?q=qqqzzzxv')
  })

  it('names the place in a plain heading that does not change or replay while typing', () => {
    renderLibrary('/library/all')
    const h1 = heading()
    expect(h1).not.toHaveAttribute('data-reveal')
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search files' }), { target: { value: 'd' } })
    expect(heading()).toBe(h1)
    expect(h1).toHaveTextContent('All files')
    expect(screen.getByText(/matching “d”/)).toBeInTheDocument()
  })

  it('lets plain text cells fall through to the row and keeps controls above it', async () => {
    renderLibrary('/library/all')
    const notLinked = (await screen.findAllByText('Not linked yet'))[0]!
    expect(notLinked.closest('[role="cell"]')).not.toHaveClass('z-[1]')
    const chip = screen.getAllByRole('button', { name: /^Go to / })[0]!
    expect(chip).toHaveClass('relative', 'z-[1]')
  })

  it('hides the date column and keeps row actions in view when the table is narrow', () => {
    renderLibrary('/library/unlinked')
    const header = screen.getByRole('columnheader', { name: 'Modified' })
    expect(header.className).toContain('@max-[48rem]/table:hidden')
    expect(screen.getByTestId('library-scroller').className).toContain('@container/table')
    const first = view().unlinked[0]!
    expect(screen.getByRole('button', { name: `Choose a concept for ${first.name}` })).toBeInTheDocument()
  })

  it('switches row density from the compact icon toggle too', () => {
    renderLibrary('/library/all')
    fireEvent.click(screen.getByRole('button', { name: 'Use compact rows' }))
    expect(screen.getByRole('button', { name: 'Use comfortable rows' })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'Compact' })).toHaveAttribute('aria-checked', 'true')
  })

  it('names the Recent scope and adds a quiet hint under a short list', () => {
    const files = view().files.slice(0, 3)
    act(() => files.forEach((f) => actions().recordOpened(f.path)))
    renderLibrary('/library/recent')
    expect(heading()).toHaveTextContent('Recent')
    expect(screen.getByText(/The files you opened most recently\./)).toBeInTheDocument()
    expect(
      screen.getByText('Files you open from a map, Home or the Library appear here.'),
    ).toBeInTheDocument()
  })

  it('sends an unknown scope to All files', () => {
    renderLibrary('/library/nope')
    expect(location()).toBe('/library/all')
  })
})
