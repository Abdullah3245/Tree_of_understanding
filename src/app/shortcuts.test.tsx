import { render, screen } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useShellStore } from '@/app/shellStore'
import { isTypingTarget, useGlobalShortcuts } from '@/app/shortcuts'
import { hydrateStarter, press, store } from '@/app/testing'
import { useAppStore } from '@/lib/store'

const BFS_NOTE = 'Algorithms/Notes/BFS_shortest_paths.pdf'
const toggleSidebar = vi.fn()

function Harness() {
  useGlobalShortcuts({ toggleSidebar })
  const location = useLocation()
  return (
    <>
      <input aria-label="Map name" />
      <p data-testid="path">{location.pathname}</p>
    </>
  )
}

function renderHarness(at = '/') {
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Harness />
    </MemoryRouter>,
  )
}

const shellState = () => useShellStore.getState()

beforeEach(() => {
  hydrateStarter()
  toggleSidebar.mockClear()
})

describe('global shortcuts', () => {
  it('⌘K and Ctrl+K toggle the command palette', () => {
    renderHarness()
    const e = press(document.body, { key: 'k', metaKey: true })
    expect(e.defaultPrevented).toBe(true)
    expect(shellState().paletteOpen).toBe(true)
    press(document.body, { key: 'K', ctrlKey: true })
    expect(shellState().paletteOpen).toBe(false)
  })

  it('⌘K works from inside a text field, but not while a shell dialog is open', () => {
    renderHarness()
    press(screen.getByLabelText('Map name'), { key: 'k', metaKey: true })
    expect(shellState().paletteOpen).toBe(true)
    shellState().setPaletteOpen(false)
    shellState().openDialog({ kind: 'newMap' })
    press(document.body, { key: 'k', metaKey: true })
    expect(shellState().paletteOpen).toBe(false)
  })

  it('⌘\\ toggles the sidebar', () => {
    renderHarness()
    press(document.body, { key: '\\', metaKey: true })
    expect(toggleSidebar).toHaveBeenCalledTimes(1)
  })

  it('⌘, opens Settings and closes the palette', () => {
    renderHarness('/map/m_algorithms')
    shellState().setPaletteOpen(true)
    shellState().openDialog({ kind: 'help' })
    press(document.body, { key: ',', metaKey: true })
    expect(screen.getByTestId('path')).toHaveTextContent(/^\/settings\/profile$/)
    expect(shellState().paletteOpen).toBe(false)
    expect(shellState().dialog).toBeNull()
  })

  it('⌘K does not open the palette over another area’s dialog or the relationship popover', () => {
    renderHarness()
    const other = document.createElement('div')
    other.setAttribute('data-slot', 'dialog-content')
    other.setAttribute('data-state', 'open')
    document.body.append(other)
    press(document.body, { key: 'k', metaKey: true })
    expect(shellState().paletteOpen).toBe(false)
    other.setAttribute('data-state', 'closed') // a dialog playing its exit animation no longer counts
    press(document.body, { key: 'k', metaKey: true })
    expect(shellState().paletteOpen).toBe(true)
    other.remove()
    press(document.body, { key: 'k', metaKey: true })
    expect(shellState().paletteOpen).toBe(false)

    useAppStore.setState({ pendingLink: { files: [], conceptId: 'c_dijkstra', anchor: null } })
    press(document.body, { key: 'k', metaKey: true })
    expect(shellState().paletteOpen).toBe(false)
    useAppStore.setState({ pendingLink: null })
  })

  it('? opens the help guide, except while typing', () => {
    renderHarness()
    press(screen.getByLabelText('Map name'), { key: '?', shiftKey: true })
    expect(shellState().dialog).toBeNull()
    press(document.body, { key: '?', shiftKey: true })
    expect(shellState().dialog).toEqual({ kind: 'help' })
  })

  it('? does nothing while the palette is open', () => {
    renderHarness()
    shellState().setPaletteOpen(true)
    press(document.body, { key: '?', shiftKey: true })
    expect(shellState().dialog).toBeNull()
  })

  it('⌘Z undoes and ⇧⌘Z redoes the last change', () => {
    renderHarness()
    void store().linkFile(BFS_NOTE, 'c_dijkstra')
    expect(store().past).toHaveLength(1)
    press(document.body, { key: 'z', metaKey: true })
    expect(store().past).toHaveLength(0)
    expect(store().future).toHaveLength(1)
    press(document.body, { key: 'z', metaKey: true, shiftKey: true })
    expect(store().past).toHaveLength(1)
  })

  it('stays quiet while the workspace is locked', () => {
    renderHarness()
    store().setPrefs({ locked: true })
    press(document.body, { key: 'k', metaKey: true })
    press(document.body, { key: '\\', metaKey: true })
    expect(shellState().paletteOpen).toBe(false)
    expect(toggleSidebar).not.toHaveBeenCalled()
  })

  it('treats inputs, textareas and selects as typing targets', () => {
    expect(isTypingTarget(document.createElement('input'))).toBe(true)
    expect(isTypingTarget(document.createElement('textarea'))).toBe(true)
    expect(isTypingTarget(document.createElement('select'))).toBe(true)
    expect(isTypingTarget(document.body)).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
  })
})
