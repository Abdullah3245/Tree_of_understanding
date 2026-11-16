import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { emptyIndex } from '@/lib/model/validate'
import { buildStarterMaps } from '@/lib/sample/starter'
import { useAppStore } from '@/lib/store'

const mocks = vi.hoisted(() => ({
  supported: true,
  openFolder: vi.fn<() => Promise<'opened' | 'cancelled' | 'unsupported'>>(),
  resolveExternalChange: vi.fn<(choice: 'disk' | 'mine') => Promise<void>>(),
}))
vi.mock('@/lib/persist', () => ({
  workspace: { openFolder: mocks.openFolder, resolveExternalChange: mocks.resolveExternalChange },
}))
vi.mock('@/lib/fs/folderProvider', () => ({ isFolderAccessSupported: () => mocks.supported }))

// imported after the mocks
const {
  OpenFolderDialog,
  ExternalChangeDialog,
  WorkspaceGate,
  IndexProgress,
  GATE_DELAY_MS,
  GATE_MIN_VISIBLE_MS,
} = await import('@/features/workspace')

const initial = useAppStore.getState()
beforeEach(() => {
  useAppStore.setState(initial, true)
  mocks.supported = true
  mocks.openFolder.mockReset()
  mocks.resolveExternalChange.mockReset().mockResolvedValue(undefined)
})
afterEach(() => {
  vi.useRealTimers()
})

describe('OpenFolderDialog', () => {
  it('explains the three promises and shows the one file the folder gains', () => {
    render(<OpenFolderDialog open onOpenChange={() => {}} />)
    const dialog = screen.getByRole('dialog', { name: 'Map your own course folder' })
    expect(dialog).toHaveTextContent('Your files stay on this computer. Nothing is uploaded.')
    expect(dialog).toHaveTextContent(
      'One small index file, tree-of-understanding.tou, is added to the folder.',
    )
    expect(dialog).toHaveTextContent('Linking never copies or moves a file.')
    expect(dialog).toHaveTextContent('Choose a folder inside Documents, for example Documents/School.')
    expect(screen.getByRole('button', { name: 'Choose folder' })).toBeEnabled()
  })
  it('Choose folder opens the picker in the click; a cancelled picker keeps the dialog open and quiet', async () => {
    const onOpenChange = vi.fn()
    mocks.openFolder.mockResolvedValue('cancelled')
    render(<OpenFolderDialog open onOpenChange={onOpenChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Choose folder' }))
    expect(mocks.openFolder).toHaveBeenCalledTimes(1)
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(screen.queryByRole('alert')).toBeNull()
  })
  it('closes once a folder is opened', async () => {
    const onOpenChange = vi.fn()
    const onOpened = vi.fn()
    mocks.openFolder.mockResolvedValue('opened')
    render(<OpenFolderDialog open onOpenChange={onOpenChange} onOpened={onOpened} />)
    await userEvent.click(screen.getByRole('button', { name: 'Choose folder' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
    expect(onOpened).toHaveBeenCalled()
  })
  it('steps aside as soon as the picked folder starts being read', () => {
    const onOpenChange = vi.fn()
    render(<OpenFolderDialog open onOpenChange={onOpenChange} />)
    act(() =>
      useAppStore
        .getState()
        .setActivity({ kind: 'open', name: 'School', phase: 'listing', found: 0, startedAt: 0 }),
    )
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
  it('a failure is explained in place', async () => {
    mocks.openFolder.mockRejectedValue(new DOMException('no', 'NotAllowedError'))
    render(<OpenFolderDialog open onOpenChange={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Choose folder' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Couldn't open that folder. Chrome did not allow",
    )
  })
  it('a failure after the dialog host unmounted the dialog becomes an error toast, never silence', async () => {
    let fail!: (e: unknown) => void
    mocks.openFolder.mockImplementation(() => new Promise((_, reject) => (fail = reject)))
    const { unmount } = render(<OpenFolderDialog open onOpenChange={() => {}} />)
    await userEvent.click(screen.getByRole('button', { name: 'Choose folder' }))
    unmount() // the host closes the dialog when reading starts (activity 'open')
    await act(async () => fail(new DOMException('gone', 'NotFoundError')))
    expect(useAppStore.getState().toasts.at(-1)).toMatchObject({
      kind: 'error',
      message: "Couldn't open that folder. It was moved or deleted while it was being read.",
    })
  })
  it('in a read-only second tab it says why the folder cannot be changed here', () => {
    useAppStore.getState().setReadOnly(true)
    render(<OpenFolderDialog open onOpenChange={() => {}} />)
    expect(screen.getByRole('dialog')).toHaveTextContent('This workspace is open in another tab.')
    expect(screen.getByRole('button', { name: 'Choose folder' })).toBeDisabled()
  })
  it('without the File System Access API: a warning, and the primary action is disabled', () => {
    mocks.supported = false
    render(<OpenFolderDialog open onOpenChange={() => {}} />)
    expect(screen.getByRole('dialog')).toHaveTextContent('Opening a folder needs desktop Chrome or Edge.')
    expect(screen.getByRole('button', { name: 'Choose folder' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled()
  })
})

describe('ExternalChangeDialog', () => {
  const conflict = () =>
    act(() => useAppStore.getState().setExternalChange({ diskUpdatedAt: new Date().toISOString() }))
  it('appears only while the .tou is in conflict', () => {
    render(<ExternalChangeDialog />)
    expect(screen.queryByRole('dialog')).toBeNull()
    conflict()
    const dialog = screen.getByRole('dialog', { name: 'tree-of-understanding.tou changed on disk' })
    expect(dialog).toHaveTextContent("A backup of the version you don't keep is saved next to it.")
    expect(screen.queryByRole('button', { name: /close/i })).toBeNull()
  })
  it('Esc does not dismiss it: a choice is required', async () => {
    render(<ExternalChangeDialog />)
    conflict()
    await userEvent.keyboard('{Escape}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
  it('each button resolves the conflict its way', async () => {
    mocks.resolveExternalChange.mockImplementation(async () => {
      useAppStore.getState().setExternalChange(null)
    })
    render(<ExternalChangeDialog />)
    conflict()
    await userEvent.click(screen.getByRole('button', { name: 'Keep my changes' }))
    expect(mocks.resolveExternalChange).toHaveBeenLastCalledWith('mine')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    conflict()
    await userEvent.click(screen.getByRole('button', { name: 'Load the version on disk' }))
    expect(mocks.resolveExternalChange).toHaveBeenLastCalledWith('disk')
  })
})

describe('WorkspaceGate', () => {
  // Only the clocks the gate uses: Motion's frame loop keeps the real requestAnimationFrame.
  const fakeClock = () => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance', 'Date'] })
  const activity = (phase: 'listing' | 'indexing', found: number) =>
    act(() =>
      useAppStore.getState().setActivity({ kind: 'open', name: 'School', phase, found, startedAt: 0 }),
    )
  it('a fast folder (< 400 ms) never shows the gate', () => {
    fakeClock()
    render(<WorkspaceGate />)
    activity('listing', 0)
    act(() => vi.advanceTimersByTime(GATE_DELAY_MS - 50))
    act(() => useAppStore.getState().setActivity(null))
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.queryByTestId('workspace-gate')).toBeNull()
  })
  it('a slow folder shows the live steps, then closes when the index is built', async () => {
    fakeClock()
    render(<WorkspaceGate />)
    activity('listing', 0)
    useAppStore.getState().loadIndex({ ...emptyIndex('School'), ...buildStarterMaps() })
    act(() => vi.advanceTimersByTime(GATE_DELAY_MS))
    const gate = screen.getByRole('dialog', { name: 'Reading School' })
    expect(gate).toHaveFocus()
    expect(gate).toHaveTextContent('Looking through every subfolder')
    activity('listing', 250)
    expect(gate).toHaveTextContent('250')
    activity('indexing', 520)
    expect(gate.querySelector('[data-state="active"]')).toHaveTextContent('Building your index')
    expect(fireEvent.keyDown(gate, { key: 'Tab' })).toBe(false) // Tab is swallowed: nothing behind can take focus
    // what a successful open does: the new workspace is mounted (new source), then the activity is cleared
    act(() => {
      useAppStore.setState({ source: { id: 'folder', kind: 'folder', name: 'School' } })
      useAppStore.getState().setActivity(null)
    })
    expect(gate).toHaveTextContent('27 concepts in 3 maps') // counts of the index now in the store
    act(() => vi.advanceTimersByTime(GATE_MIN_VISIBLE_MS))
    vi.useRealTimers() // let the 200 ms exit fade run
    await waitFor(() => expect(screen.queryByTestId('workspace-gate')).toBeNull())
  })
  it('a folder that cannot be read closes the gate at once, without claiming an index was built', async () => {
    fakeClock()
    render(<WorkspaceGate />)
    activity('listing', 0)
    act(() => vi.advanceTimersByTime(GATE_DELAY_MS))
    expect(screen.getByTestId('workspace-gate')).toBeInTheDocument()
    act(() => useAppStore.getState().setActivity(null)) // openFolder threw: the source never changed
    expect(screen.queryByText(/concepts? in \d+ maps?/)).toBeNull()
    vi.useRealTimers() // no 600 ms minimum: only the 200 ms exit fade runs
    await waitFor(() => expect(screen.queryByTestId('workspace-gate')).toBeNull(), { timeout: 500 })
  })
  it('ignores re-listing the folder that is already open', () => {
    fakeClock()
    render(<WorkspaceGate />)
    act(() =>
      useAppStore
        .getState()
        .setActivity({ kind: 'rescan', name: 'School', phase: 'listing', found: 10, startedAt: 0 }),
    )
    act(() => vi.advanceTimersByTime(2000))
    expect(screen.queryByTestId('workspace-gate')).toBeNull()
  })
})

describe('IndexProgress', () => {
  it('renders nothing once search is ready', () => {
    const { container } = render(<IndexProgress status={{ phase: 'ready', done: 583, total: 583 }} />)
    expect(container).toBeEmptyDOMElement()
  })
  it('status-bar line while reading text', () => {
    render(<IndexProgress status={{ phase: 'indexing', done: 120, total: 500 }} />)
    expect(screen.getByText('Reading text · 120 of 500')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Reading text for search' })).toHaveAttribute(
      'aria-valuenow',
      '120',
    )
  })
  it('block variant with failures', () => {
    render(<IndexProgress variant="block" status={{ phase: 'indexing', done: 40, total: 83, failed: 3 }} />)
    expect(screen.getByText('40 / 83')).toBeInTheDocument()
    expect(screen.getByText('3 files could not be read')).toBeInTheDocument()
  })
})
