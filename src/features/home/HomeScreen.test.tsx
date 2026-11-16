import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hydrateCourse } from '@/features/folders/test-utils'
import { HomeScreen } from '@/features/home'
import { HOME_UNLINKED_LIMIT } from '@/features/home/UnlinkedList'
import type { FilePath } from '@/lib/model/types'
import type { Suggestion } from '@/lib/search/suggest'
import { selectView, useAppStore } from '@/lib/store'

const persist = vi.hoisted(() => ({ resetWorkspace: vi.fn(), openFile: vi.fn(async () => 'opened') }))
vi.mock('@/lib/persist', () => ({ workspace: { provider: () => ({}), ...persist } }))

// The search area's hook is mocked so a test can choose which file gets which suggestion.
const suggest = vi.hoisted(() => ({
  byPath: new Map<string, { status: 'pending' | 'ready' | 'none'; suggestion: Suggestion | null }>(),
}))
vi.mock('@/features/search', () => ({
  useSuggestion: (path: FilePath) => suggest.byPath.get(path) ?? { status: 'none', suggestion: null },
}))

function Probe() {
  const loc = useLocation()
  return <output data-testid="location">{loc.pathname + loc.search}</output>
}
function renderHome() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="*" element={<HomeScreen />} />
      </Routes>
      <Probe />
    </MemoryRouter>,
  )
}
const section = (name: string) => screen.getByRole('region', { name: new RegExp(`^${name}`) })
const strong = (conceptId: string): Suggestion => ({
  top: { conceptId, score: 0.8, terms: ['greedy'] },
  strength: 'strong',
  candidates: [{ conceptId, score: 0.8, terms: ['greedy'] }],
  ms: 1,
})

beforeEach(async () => {
  suggest.byPath.clear()
  await hydrateCourse(useAppStore, { prefs: { studentName: 'Jimmy Chen' } })
})
afterEach(() => {
  vi.clearAllMocks()
})

describe('HomeScreen', () => {
  it('greets the student by first name, and as "Demo Student" in Demo mode (D14)', () => {
    renderHome()
    expect(screen.getByTestId('home-greeting')).toHaveTextContent('Welcome back, Jimmy.')
    act(() => useAppStore.getState().setPrefs({ demoMode: true }))
    expect(screen.getByTestId('home-greeting')).toHaveTextContent('Welcome back, Demo Student.')
    expect(screen.queryByText(/Jimmy/)).toBeNull()
  })

  it('plays the heading reveal on the first visit of a session only', () => {
    const first = renderHome()
    first.unmount()
    renderHome() // tests share the module, so Home has been entered by now
    const h1 = screen.getByRole('heading', { level: 1, name: 'Make room for understanding.' })
    expect(h1.querySelector('[data-reveal]')).toBeNull()
    expect(h1).toHaveTextContent('Make room for understanding.')
  })

  it('shows one card per map, each a link into its map, with a working favorite toggle', () => {
    renderHome()
    const maps = selectView(useAppStore.getState()).maps
    expect(maps.length).toBeGreaterThan(0)
    for (const map of maps)
      expect(screen.getByRole('link', { name: `Open ${map.name} map` })).toHaveAttribute(
        'href',
        `/map/${map.id}`,
      )
    const first = maps[0]!
    const star = screen.getByRole('button', { name: new RegExp(`favorite ${first.name}$`, 'i') })
    const was = star.getAttribute('aria-pressed')
    fireEvent.click(star)
    expect(star.getAttribute('aria-pressed')).not.toBe(was)
    expect(selectView(useAppStore.getState()).mapById.get(first.id)?.starred).toBe(was !== 'true')
  })

  it('lists the newest unlinked files with the count of all of them', () => {
    renderHome()
    const unlinked = selectView(useAppStore.getState()).unlinked
    expect(unlinked.length).toBeGreaterThan(0)
    const region = section('Waiting for a connection')
    expect(within(region).getByText(`${unlinked.length}`)).toBeInTheDocument()
    const rows = within(region).getAllByRole('button', { name: /^Open / })
    expect(rows).toHaveLength(Math.min(HOME_UNLINKED_LIMIT, unlinked.length))
    expect(within(region).getAllByText('No clear match')).toHaveLength(rows.length)
    expect(within(region).getByRole('link', { name: 'View all' })).toHaveAttribute(
      'href',
      '/library/unlinked',
    )
  })

  it('"Link" with a suggestion opens the relationship popover for that concept, anchored to the button (R7, R10)', () => {
    const newest = [...selectView(useAppStore.getState()).unlinked].sort(
      (a, b) => b.modified - a.modified,
    )[0]!
    suggest.byPath.set(newest.path, { status: 'ready', suggestion: strong('c_greedy') })
    renderHome()
    const region = section('Waiting for a connection')
    expect(within(region).getByText('Suggested:')).toHaveClass('sr-only') // the chip carries the visible cue
    expect(within(region).getByText('Greedy')).toBeInTheDocument()
    fireEvent.click(within(region).getByRole('button', { name: `Link ${newest.name} to Greedy` }))
    const pending = useAppStore.getState().pendingLink
    expect(pending?.conceptId).toBe('c_greedy')
    expect(pending?.files).toEqual([{ status: 'inside', path: newest.path }])
    expect(pending?.anchor).not.toBeNull()
  })

  it('"Link" without a suggestion asks which concept, then proposes the link', async () => {
    const newest = [...selectView(useAppStore.getState()).unlinked].sort(
      (a, b) => b.modified - a.modified,
    )[0]!
    renderHome()
    fireEvent.click(screen.getByRole('button', { name: `Link ${newest.name} to a concept` }))
    const dialog = await screen.findByRole('dialog', { name: 'Choose a concept.' })
    // The linking area's ConceptPicker: a combobox over a listbox of concept options.
    fireEvent.change(within(dialog).getByRole('combobox', { name: 'Find target concept' }), {
      target: { value: 'Greedy' },
    })
    fireEvent.click(within(dialog).getAllByRole('option', { name: /^Greedy/ })[0]!)
    await waitFor(() => expect(useAppStore.getState().pendingLink?.conceptId).toBe('c_greedy'))
    expect(useAppStore.getState().pendingLink?.files).toEqual([{ status: 'inside', path: newest.path }])
  })

  it('shows recently opened files, each linking to where it lives', () => {
    renderHome()
    const recent = useAppStore.getState().local.recent
    expect(recent.length).toBeGreaterThan(0)
    const region = section('Recently opened')
    const links = within(region)
      .getAllByRole('link')
      .filter((a) => a.getAttribute('href') !== '/library/recent')
    expect(links).toHaveLength(Math.min(4, recent.length))
    fireEvent.click(links[0]!)
    expect(screen.getByTestId('location').textContent).toContain('file=')
  })

  it('first run: the sample banner offers to open a folder and stays dismissed', async () => {
    renderHome()
    const banner = screen.getByTestId('sample-banner')
    expect(within(banner).getByRole('button', { name: 'Open the 5-step guide' })).toBeInTheDocument()
    fireEvent.click(within(banner).getByRole('button', { name: 'Dismiss sample workspace message' }))
    await waitFor(() => expect(screen.queryByTestId('sample-banner')).toBeNull()) // after its collapse
    expect(useAppStore.getState().prefs.sampleBannerDismissed).toBe(true)
  })

  it('shows a skeleton until the workspace has loaded', () => {
    useAppStore.setState({ booted: false })
    renderHome()
    expect(screen.getByText('Loading your workspace…').closest('[aria-busy="true"]')).not.toBeNull()
    expect(screen.queryByRole('region', { name: /^Your maps/ })).toBeNull()
  })

  it('with no maps, invites a new map or the starter maps back', () => {
    const state = useAppStore.getState()
    useAppStore.setState({ index: { ...state.index, maps: [] } })
    renderHome()
    expect(screen.getByText('Make space for a new subject.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Restore starter maps' }))
    expect(persist.resetWorkspace).toHaveBeenCalledTimes(1)
  })
})
