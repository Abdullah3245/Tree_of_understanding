// MapScreen lives in src/features/map, but this test sits in a W2-owned folder (the map folder's tests belong to W1).
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MapScreen } from '@/features/map/MapScreen'
import { hydrateSample } from '@/features/linking/test-utils'
import { useAppStore } from '@/lib/store'

vi.mock('@/features/map', () => ({
  MapCanvas: () => <div data-testid="map-canvas" />,
  startConnecting: vi.fn(),
  openEdgeEditor: vi.fn(),
  getNodeClientRect: vi.fn(() => null),
  useMapUi: { getState: () => ({ openEditor: vi.fn() }) },
}))
vi.mock('@/lib/persist', () => ({
  workspace: {
    getFile: vi.fn(async () => new File(['hello'], 'x.md')),
    openFile: vi.fn(),
    importFiles: vi.fn(async () => []),
    confirmLink: vi.fn(async () => 1),
    provider: vi.fn(),
  },
}))

beforeEach(async () => {
  await hydrateSample()
})

const at = (url: string, mapId = 'm_algorithms') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <MapScreen mapId={mapId} />
    </MemoryRouter>,
  )

describe('MapScreen', () => {
  it('shows the overview when nothing is selected', () => {
    at('/map/m_algorithms')
    expect(screen.getByTestId('map-canvas')).toBeInTheDocument()
    expect(screen.getByTestId('overview-panel')).toBeInTheDocument()
  })

  it('switches to the concept panel from the URL and back to the overview', async () => {
    const user = userEvent.setup()
    at('/map/m_algorithms?concept=c_bfs')
    expect(screen.getByTestId('concept-panel')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Clear selection' }))
    expect(await screen.findByTestId('overview-panel')).toBeInTheDocument()
  })

  it('falls back to the overview for a concept that does not exist', () => {
    at('/map/m_algorithms?concept=c_nope')
    expect(screen.getByTestId('overview-panel')).toBeInTheDocument()
  })

  it('opens the untouched panel at 320 px below 1360 px and keeps a width the user chose', () => {
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({
      ...original(query),
      matches: query.includes('max-width: 84.99rem'),
    })) as typeof window.matchMedia
    try {
      useAppStore
        .getState()
        .setPrefs({ panelSizes: { ...useAppStore.getState().prefs.panelSizes, detail: 380 } })
      const { unmount } = at('/map/m_algorithms')
      expect(screen.getByRole('separator', { name: 'Resize side panel' })).toHaveAttribute(
        'aria-valuenow',
        '320',
      )
      unmount()
      useAppStore
        .getState()
        .setPrefs({ panelSizes: { ...useAppStore.getState().prefs.panelSizes, detail: 440 } })
      at('/map/m_algorithms')
      expect(screen.getByRole('separator', { name: 'Resize side panel' })).toHaveAttribute(
        'aria-valuenow',
        '440',
      )
    } finally {
      window.matchMedia = original
    }
  })

  it('on a narrow window the panel is a sheet that opens for a concept and can be closed', async () => {
    const user = userEvent.setup()
    const original = window.matchMedia
    window.matchMedia = ((query: string) => ({
      ...original(query),
      matches: query.includes('max-width'),
    })) as typeof window.matchMedia
    try {
      at('/map/m_algorithms?concept=c_bfs')
      expect(screen.getByTestId('concept-panel')).toBeVisible()
      await user.click(screen.getByRole('button', { name: 'Hide details' }))
      expect(screen.getByRole('complementary', { hidden: true })).not.toBeVisible()
      await user.click(screen.getByRole('button', { name: 'Details' }))
      expect(screen.getByTestId('concept-panel')).toBeVisible()
    } finally {
      window.matchMedia = original
    }
  })

  it('says so when the map no longer exists', () => {
    at('/map/m_gone', 'm_gone')
    expect(screen.getByRole('heading', { name: 'This map no longer exists.' })).toBeInTheDocument()
  })

  it('resizes the panel with the keyboard within 320–480 px and saves it', () => {
    useAppStore
      .getState()
      .setPrefs({ panelSizes: { ...useAppStore.getState().prefs.panelSizes, detail: 400 } })
    at('/map/m_algorithms')
    const sep = screen.getByRole('separator', { name: 'Resize side panel' })
    fireEvent.keyDown(sep, { key: 'ArrowLeft' })
    expect(useAppStore.getState().prefs.panelSizes.detail).toBe(416)
    fireEvent.keyDown(sep, { key: 'End' })
    expect(useAppStore.getState().prefs.panelSizes.detail).toBe(480)
    fireEvent.keyDown(sep, { key: 'ArrowLeft' })
    expect(useAppStore.getState().prefs.panelSizes.detail).toBe(480)
    fireEvent.keyDown(sep, { key: 'Home' })
    expect(useAppStore.getState().prefs.panelSizes.detail).toBe(320)
  })
})
