import { render, screen } from '@testing-library/react'
import { MotionGlobalConfig } from 'motion/react'
import { MemoryRouter } from 'react-router'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { hydrateStarter, setViewport } from '@/app/testing'
import { AppRoutes } from '@/routes'

// Every screen is a stand-in: this file checks the route table (PLAN §2), not the screens.
vi.mock('@/features/home', () => ({ HomeScreen: () => <h1>Home screen</h1> }))
vi.mock('@/features/library', () => ({ LibraryScreen: () => <h1>Library screen</h1> }))
vi.mock('@/features/settings', () => ({ SettingsPage: () => <h1>Settings screen</h1> }))
vi.mock('@/features/folders', () => ({
  FoldersScreen: ({ mapId }: { mapId: string }) => <h1>Folders of {mapId}</h1>,
}))
vi.mock('@/features/map/MapScreen', () => ({
  MapScreen: ({ mapId }: { mapId: string }) => <h1>Map of {mapId}</h1>,
}))
vi.mock('@/features/lab', () => ({ LabPage: () => <h1>Lab screen</h1> }))
vi.mock('@/features/hello', () => ({
  HelloWorld: () => <h1>Hello world</h1>,
  HelloStyles: () => <h1>Hello styles</h1>,
}))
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
  PrivacyCard: () => null,
  PrivacyStatusButton: () => null,
  ShareLinkBanner: () => <p>Shared map link</p>,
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
    resetWorkspace: vi.fn(),
  },
}))

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
})

beforeEach(() => {
  setViewport(true)
  hydrateStarter()
})

const renderAt = (at: string) =>
  render(
    <MemoryRouter initialEntries={[at]}>
      <AppRoutes />
    </MemoryRouter>,
  )

describe('routes (PLAN §2)', () => {
  it('renders Home inside the shell at /', () => {
    renderAt('/')
    expect(screen.getByRole('heading', { name: 'Home screen' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Workspace' })).toBeInTheDocument()
  })

  it('sends an unknown address to Home', () => {
    renderAt('/nowhere/at/all')
    expect(screen.getByRole('heading', { name: 'Home screen' })).toBeInTheDocument()
  })

  it('shows the map, or its Folders view with ?view=folders', () => {
    const { unmount } = renderAt('/map/m_algorithms')
    expect(screen.getByRole('heading', { name: 'Map of m_algorithms' })).toBeInTheDocument()
    unmount()
    renderAt('/map/m_algorithms?view=folders')
    expect(screen.getByRole('heading', { name: 'Folders of m_algorithms' })).toBeInTheDocument()
  })

  it('shows an empty state with a way home for a map that does not exist', () => {
    renderAt('/map/m_gone')
    expect(screen.getByText('This map no longer exists.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Go home' })).toBeInTheDocument()
  })

  it('shows the share-link banner on a map opened from a share link', () => {
    renderAt('/map/m_algorithms?share=abc')
    expect(screen.getByText('Shared map link')).toBeInTheDocument()
  })

  it('routes Library scopes and Settings sections', () => {
    const { unmount } = renderAt('/library/unlinked')
    expect(screen.getByRole('heading', { name: 'Library screen' })).toBeInTheDocument()
    unmount()
    renderAt('/settings/lock')
    expect(screen.getByRole('heading', { name: 'Settings screen' })).toBeInTheDocument()
  })

  it('loads Lab lazily inside the shell', async () => {
    renderAt('/lab')
    expect(await screen.findByRole('heading', { name: 'Lab screen' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: 'Workspace' })).toBeInTheDocument()
  })

  it('loads Hello world and Hello styles lazily, outside the shell', async () => {
    const { unmount } = renderAt('/hello')
    expect(await screen.findByRole('heading', { name: 'Hello world' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Workspace' })).toBeNull()
    unmount()
    renderAt('/styles')
    expect(await screen.findByRole('heading', { name: 'Hello styles' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation', { name: 'Workspace' })).toBeNull()
  })
})
