import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MotionGlobalConfig } from 'motion/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppShell } from '@/app/AppShell'
import { useShellStore } from '@/app/shellStore'
import { ThemeSync } from '@/app/ThemeSync'
import { hydrateStarter, press, setViewport, store } from '@/app/testing'
import { applyTheme } from '@/lib/theme'

// The shell's neighbours are tested in their own areas; here they are stand-ins so the layout is what is measured.
vi.mock('@/features/search', () => ({ CommandPalette: () => null }))
vi.mock('@/features/linking', () => ({ RelationshipPopover: () => null }))
vi.mock('@/features/workspace', () => ({
  WorkspaceGate: () => null,
  ExternalChangeDialog: () => null,
  OpenFolderDialog: () => null,
  IndexProgress: () => null,
}))
vi.mock('@/features/privacy', () => ({
  LOCK_SHORTCUT: 'mod+shift+l',
  PrivacyCard: () => <p>Demo mode card</p>,
  PrivacyStatusButton: () => null,
  lockNow: vi.fn(),
  useLockAvailable: () => false,
  useDemoRouteGuard: () => undefined,
}))
vi.mock('@/lib/persist', () => ({
  workspace: {
    flush: vi.fn(async () => undefined),
    reconnect: vi.fn(async () => undefined),
    openFolder: vi.fn(async () => undefined),
    openSample: vi.fn(async () => undefined),
    importFiles: vi.fn(async () => []),
    resetWorkspace: vi.fn(async () => undefined),
  },
}))

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
})

beforeEach(() => {
  setViewport(true)
  hydrateStarter()
})

function renderShell(at = '/') {
  return render(shellTree(at))
}

function shellTree(at: string) {
  return (
    <MemoryRouter initialEntries={[at]}>
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<h1>Home screen</h1>} />
          <Route path="map/:mapId" element={<h1>Map screen</h1>} />
          <Route path="library/:scope" element={<h1>Library screen</h1>} />
          <Route path="settings/:section?" element={<h1>Settings screen</h1>} />
        </Route>
      </Routes>
    </MemoryRouter>
  )
}

describe('AppShell layout', () => {
  it('renders the landmarks: workspace nav, topbar, main, status bar and notifications', () => {
    renderShell()
    expect(screen.getByRole('navigation', { name: 'Workspace' })).toBeInTheDocument()
    expect(screen.getByRole('banner')).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Breadcrumb' })).toBeInTheDocument()
    const main = screen.getByRole('main')
    expect(within(main).getByRole('heading', { name: 'Home screen' })).toBeInTheDocument()
    expect(screen.getByRole('contentinfo')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Notifications' })).toBeInTheDocument()
  })

  it('puts "Skip to content" first in the tab order and moves focus to main', async () => {
    const user = userEvent.setup()
    renderShell()
    await user.tab()
    const skip = screen.getByRole('link', { name: 'Skip to content' })
    expect(skip).toHaveFocus()
    await user.click(skip)
    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('lists every map with its file count, and the library scopes', () => {
    renderShell()
    const maps = screen.getByRole('list', { name: 'Your maps' })
    expect(within(maps).getByRole('link', { name: /Algorithms/ })).toHaveAttribute(
      'href',
      '/map/m_algorithms',
    )
    expect(within(maps).getByRole('link', { name: /Biology/ })).toHaveAttribute('href', '/map/m_bio')
    const library = screen.getByRole('list', { name: 'Library' })
    for (const name of [/All files/, /Recent/, /Unlinked files/])
      expect(within(library).getByRole('link', { name })).toBeInTheDocument()
  })

  it('names the screen in the breadcrumb and the document title', () => {
    renderShell('/map/m_algorithms')
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(crumbs).getByRole('link', { name: 'Your maps' })).toHaveAttribute('href', '/')
    expect(within(crumbs).getByText('Algorithms')).toHaveAttribute('aria-current', 'page')
    expect(document.title).toBe('Algorithms · Tree of Understanding')
    expect(screen.getByRole('tablist', { name: 'View mode' })).toBeInTheDocument()
  })

  it('shows the Map / Folders tabs on a map only', () => {
    renderShell('/')
    expect(screen.queryByRole('tablist', { name: 'View mode' })).toBeNull()
  })

  it('has a named control for search, filters, undo, redo and help', () => {
    renderShell()
    expect(screen.getByRole('button', { name: 'Search concepts and files' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Open search filters/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Redo' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Open guide' })).toBeEnabled()
  })

  it('enables Undo after a change', () => {
    renderShell()
    act(() => void store().linkFile('Algorithms/Notes/BFS_shortest_paths.pdf', 'c_dijkstra'))
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'Undo' })).toBeEnabled()
  })

  it('the topbar filter button opens the Library filters, and leaving the Library closes them (D15)', async () => {
    const user = userEvent.setup()
    renderShell('/map/m_algorithms')
    await user.click(screen.getByRole('button', { name: 'Open search filters' }))
    expect(screen.getByRole('heading', { name: 'Library screen' })).toBeInTheDocument()
    expect(useShellStore.getState().filtersOpen).toBe(true)
    await user.click(
      within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Home' }),
    )
    expect(useShellStore.getState().filtersOpen).toBe(false)
  })

  it('opens the next screen at its top, not where the last one was scrolled to', async () => {
    const user = userEvent.setup()
    renderShell('/settings/keyboard')
    const main = screen.getByRole('main')
    main.scrollTop = 900
    await user.click(
      within(screen.getByRole('navigation', { name: 'Workspace' })).getByRole('link', { name: 'Home' }),
    )
    expect(screen.getByRole('heading', { name: 'Home screen' })).toBeInTheDocument()
    expect(main.scrollTop).toBe(0)
  })

  it('names the Settings section in the breadcrumb as the Settings page does', () => {
    renderShell('/settings/lock')
    const crumbs = screen.getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(crumbs).getByText('Lock screen')).toHaveAttribute('aria-current', 'page')
  })

  it('points the Map / Folders tabs at the main region', () => {
    renderShell('/map/m_algorithms')
    for (const tab of screen.getAllByRole('tab')) expect(tab).toHaveAttribute('aria-controls', 'main')
  })

  it('opens the palette from the search trigger', async () => {
    const user = userEvent.setup()
    renderShell()
    await user.click(screen.getByRole('button', { name: 'Search concepts and files' }))
    expect(useShellStore.getState().paletteOpen).toBe(true)
  })
})

describe('AppShell sidebar', () => {
  it('is full width on a wide window and collapses to a rail with ⌘\\', () => {
    renderShell()
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument()
    expect(screen.getByRole('separator', { name: 'Resize sidebar' })).toBeInTheDocument()
    press(document.body, { key: '\\', metaKey: true })
    expect(useShellStore.getState().rail).toBe('closed')
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument()
    expect(screen.queryByRole('separator', { name: 'Resize sidebar' })).toBeNull()
    press(document.body, { key: '\\', metaKey: true })
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toBeInTheDocument()
  })

  it('is a rail below 1200 px and opens over the content as a dialog', async () => {
    setViewport(false)
    const user = userEvent.setup()
    renderShell()
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'Sidebar' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Expand sidebar' }))
    const overlay = screen.getByRole('dialog', { name: 'Sidebar' })
    expect(within(overlay).getByRole('button', { name: 'Close sidebar' })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Sidebar' })).toBeNull()
  })

  it('styles rail links as 40 px targets and marks the current page', () => {
    setViewport(false)
    renderShell('/library/all')
    const all = screen.getByRole('link', { name: 'All files' })
    expect(all.className).toContain('size-10')
    expect(all.className).not.toContain('=>') // never a stringified className function
    expect(all.className).toContain('bg-surface')
    expect(all).toHaveAttribute('aria-current', 'page')
    const home = screen.getByRole('link', { name: 'Home' })
    expect(home.className).toContain('size-10')
    expect(home.className).toContain('hover:bg-mist-200')
    expect(home).not.toHaveAttribute('aria-current')
  })

  it('does not pop the overlay open when a wide window becomes narrow', () => {
    const { rerender } = renderShell()
    press(document.body, { key: '\\', metaKey: true }) // wide: full → rail
    press(document.body, { key: '\\', metaKey: true }) // wide: rail → full
    expect(useShellStore.getState().rail).toBe('auto')
    setViewport(false)
    rerender(shellTree('/'))
    expect(screen.queryByRole('dialog', { name: 'Sidebar' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toBeInTheDocument()
  })

  it('closes the narrow overlay when the window widens past 1200 px', async () => {
    setViewport(false)
    const user = userEvent.setup()
    const { rerender } = renderShell()
    await user.click(screen.getByRole('button', { name: 'Expand sidebar' }))
    expect(screen.getByRole('dialog', { name: 'Sidebar' })).toBeInTheDocument()
    setViewport(true)
    rerender(shellTree('/'))
    expect(useShellStore.getState().rail).toBe('auto')
    setViewport(false)
    rerender(shellTree('/'))
    expect(screen.queryByRole('dialog', { name: 'Sidebar' })).toBeNull()
  })

  it('resizes from the keyboard and saves the width', async () => {
    const user = userEvent.setup()
    renderShell()
    const handle = screen.getByRole('separator', { name: 'Resize sidebar' })
    const before = store().prefs.panelSizes.sidebar
    handle.focus()
    await user.keyboard('{ArrowRight}')
    expect(store().prefs.panelSizes.sidebar).toBe(Math.min(320, before + 8))
    await user.keyboard('{End}')
    expect(store().prefs.panelSizes.sidebar).toBe(320)
    expect(handle).toHaveAttribute('aria-valuenow', '320')
  })
})

describe('AppShell light / dark switch', () => {
  afterEach(() => {
    applyTheme('light')
  })

  const withTheme = (at: string) => (
    <>
      <ThemeSync />
      {shellTree(at)}
    </>
  )

  it('flips the theme from the full sidebar row and from the rail button', async () => {
    const user = userEvent.setup()
    const { rerender } = render(withTheme('/'))
    const toggle = screen.getByRole('switch', { name: 'Dark mode' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    await user.click(screen.getByText('Dark mode')) // the whole row labels the switch
    expect(store().prefs.theme).toBe('dark')
    expect(document.documentElement).toHaveClass('dark')
    expect(toggle).toHaveAttribute('aria-checked', 'true')

    setViewport(false)
    rerender(withTheme('/'))
    expect(screen.queryByRole('switch', { name: 'Dark mode' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Switch to light mode' }))
    expect(store().prefs.theme).toBe('light')
    expect(document.documentElement).not.toHaveClass('dark')
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeInTheDocument()
  })
})
