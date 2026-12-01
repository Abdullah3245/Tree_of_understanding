import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hydrateSample } from '@/features/linking/test-utils'
import { FileLockDialogHost } from '@/features/privacy/FileLockDialog'
import { givePasscode } from '@/features/privacy/testing'
import { resetFileLockForTests } from '@/lib/privacy/fileLock'
import { resetLockForTests } from '@/lib/privacy/lock'
import { hashFilePassword } from '@/lib/privacy/passcode'
import { BFS_NOTE_PATH } from '@/lib/sample/datasets/course'
import { useAppStore } from '@/lib/store'
import { FilePanel } from './FilePanel'
import { readPdfPreview, type PreviewGetDocument } from './pdfPreviewCore'
import type { PreviewDeps } from './preview'

vi.mock('@/lib/persist', () => ({
  workspace: {
    getFile: vi.fn(async () => {
      throw new Error('not used: the test passes previewDeps')
    }),
    openFile: vi.fn(async () => 'opened'),
    importFiles: vi.fn(async () => []),
    confirmLink: vi.fn(async () => 1),
    provider: vi.fn(),
  },
}))

const PHRASE = /a priority queue replaces the FIFO queue/
const PASSWORD = 'tulip-42'
const store = () => useAppStore.getState()

let deps: PreviewDeps
let reads: string[]
beforeEach(async () => {
  window.localStorage.clear()
  resetFileLockForTests()
  resetLockForTests()
  const provider = await hydrateSample()
  useAppStore.setState({ toasts: [], past: [], future: [] })
  reads = []
  deps = {
    getFile: (path) => {
      reads.push(path)
      return provider.getFile(path)
    },
    cachedText: async (_ws, entry) => {
      reads.push(`cache:${entry.path}`)
      return null
    },
    extractPdf: async (bytes) =>
      readPdfPreview(getDocument as unknown as PreviewGetDocument, new Uint8Array(bytes)),
  }
})

/** A lock hashed with 1,000 rounds, set straight on the record, so these tests stay fast. */
async function lockQuickly(password = PASSWORD) {
  const lock = await hashFilePassword(password, { iterations: 1000 })
  act(() => void store().setFileLock(BFS_NOTE_PATH, lock))
}

function renderPanel() {
  return render(
    <MemoryRouter initialEntries={[`/library?file=${encodeURIComponent(BFS_NOTE_PATH)}`]}>
      <FilePanel path={BFS_NOTE_PATH} onBack={vi.fn()} previewDeps={deps} />
      <FileLockDialogHost />
    </MemoryRouter>,
  )
}

describe('FilePanel with a password lock', () => {
  it('a locked file keeps its name and type but shows the lock instead of its preview, and is never read', async () => {
    await lockQuickly()
    renderPanel()
    expect(screen.getByRole('heading', { level: 2, name: 'BFS_shortest_paths.pdf' })).toBeInTheDocument()
    expect(screen.getByText(/^File · PDF/)).toBeInTheDocument()
    expect(screen.getByTestId('lock-badge')).toHaveTextContent('Locked')
    const preview = screen.getByTestId('file-preview')
    expect(within(preview).getByText('Locked with a password')).toBeInTheDocument()
    expect(within(preview).getByRole('button', { name: 'Unlock' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open' })).toHaveAttribute('aria-disabled', 'true')
    // still linkable and starrable
    expect(screen.getByRole('button', { name: 'Link to another concept' })).not.toHaveAttribute(
      'aria-disabled',
    )
    await userEvent.setup().click(screen.getByRole('button', { name: 'Star' }))
    expect(store().index.files[BFS_NOTE_PATH]!.starred).toBe(true)
    await new Promise((r) => setTimeout(r, 50))
    expect(reads).toEqual([]) // neither the cached text nor the file itself
    expect(screen.queryByText(PHRASE)).toBeNull()
  })

  it('unlocks with the right password after a wrong one, then "Lock again" hides the preview', async () => {
    const user = userEvent.setup()
    await lockQuickly()
    renderPanel()
    await user.click(within(screen.getByTestId('file-preview')).getByRole('button', { name: 'Unlock' }))
    const dialog = await screen.findByRole('dialog', { name: 'Unlock file' })
    const field = within(dialog).getByLabelText('Password')
    await waitFor(() => expect(field).toHaveFocus())
    expect(field).toHaveAttribute('type', 'password')

    await user.type(field, 'wrong-one{Enter}')
    expect(
      await within(dialog).findByText('That password isn’t right. 4 tries left before a short wait.'),
    ).toBeInTheDocument()
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveValue('')

    await user.type(field, `${PASSWORD}{Enter}`)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await screen.findByText(PHRASE, {}, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.getByTestId('lock-badge')).toHaveTextContent('Unlocked')
    expect(screen.getByTestId('lock-announcement')).toHaveTextContent('File unlocked in this tab.')
    expect(store().past.at(-1)?.label).toBe('Lock file') // unlocking added no undo step

    await user.click(screen.getByRole('button', { name: 'Lock again' }))
    expect(screen.getByTestId('locked-preview')).toBeInTheDocument()
    expect(screen.queryByText(PHRASE)).toBeNull()
    expect(screen.getByTestId('lock-announcement')).toHaveTextContent('File locked.')
  }, 15_000)

  it('"Lock with password…" checks length and the second entry, then locks', async () => {
    const user = userEvent.setup()
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Lock with password…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Lock with a password' })
    expect(
      within(dialog).getByText(
        'Locks the file inside Tree of Understanding. The file on your computer is not changed.',
      ),
    ).toBeInTheDocument()
    const first = within(dialog).getByLabelText('Password')
    const second = within(dialog).getByLabelText('Enter it again')
    await waitFor(() => expect(first).toHaveFocus())

    await user.type(first, 'abc')
    await user.type(second, 'abc')
    await user.click(within(dialog).getByRole('button', { name: 'Lock file' }))
    expect(within(dialog).getByText('Use at least 4 characters.')).toBeInTheDocument()
    expect(first).toHaveAttribute('aria-invalid', 'true')
    expect(first).toHaveFocus()

    await user.clear(first)
    await user.type(first, PASSWORD)
    await user.clear(second)
    await user.type(second, 'tulip-43{Enter}')
    expect(within(dialog).getByText('The two passwords don’t match.')).toBeInTheDocument()
    expect(second).toHaveFocus()

    const show = within(dialog).getByRole('button', { name: 'Show password' })
    await user.click(show)
    expect(show).toHaveAttribute('aria-pressed', 'true')
    expect(first).toHaveAttribute('type', 'text')

    await user.clear(second)
    await user.type(second, `${PASSWORD}{Enter}`)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 10_000 })
    expect(store().index.files[BFS_NOTE_PATH]!.lock).toMatchObject({ v: 1, iterations: 600_000 })
    expect(JSON.stringify(store().index)).not.toContain(PASSWORD)
    expect(screen.getByTestId('locked-preview')).toBeInTheDocument()
    expect(screen.getByTestId('lock-announcement')).toHaveTextContent('File locked.')
  }, 20_000)

  it('"Remove lock…" needs the password; Undo brings the lock back', async () => {
    const user = userEvent.setup()
    await lockQuickly()
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Remove lock…' }))
    const dialog = await screen.findByRole('dialog', { name: 'Remove lock' })
    await user.type(within(dialog).getByLabelText('Password'), `${PASSWORD}{Enter}`)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(store().index.files[BFS_NOTE_PATH]!.lock).toBeUndefined()
    expect(screen.getByRole('button', { name: 'Lock with password…' })).toBeInTheDocument()
    act(() => void store().undo())
    expect(screen.getByTestId('locked-preview')).toBeInTheDocument()
  })

  it('"Forgot password?" without a workspace passcode asks for an explicit confirmation', async () => {
    const user = userEvent.setup()
    await lockQuickly()
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Unlock…' }))
    let dialog = await screen.findByRole('dialog', { name: 'Unlock file' })
    await user.click(within(dialog).getByRole('button', { name: 'Forgot password?' }))
    dialog = await screen.findByRole('dialog', { name: 'Forgot the password?' })
    expect(within(dialog).getByText(/The file itself is untouched on disk/)).toBeInTheDocument()
    expect(within(dialog).getByText(/No workspace passcode is set/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Back' }))
    dialog = await screen.findByRole('dialog', { name: 'Unlock file' })
    await user.click(within(dialog).getByRole('button', { name: 'Forgot password?' }))
    dialog = await screen.findByRole('dialog', { name: 'Forgot the password?' })
    await user.click(within(dialog).getByRole('button', { name: 'Remove lock' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(store().index.files[BFS_NOTE_PATH]!.lock).toBeUndefined()
  })

  it('"Forgot password?" with a workspace passcode needs that passcode', async () => {
    const user = userEvent.setup()
    await lockQuickly()
    await givePasscode('2580')
    renderPanel()
    await user.click(screen.getByRole('button', { name: 'Remove lock…' }))
    let dialog = await screen.findByRole('dialog', { name: 'Remove lock' })
    await user.click(within(dialog).getByRole('button', { name: 'Forgot password?' }))
    dialog = await screen.findByRole('dialog', { name: 'Forgot the password?' })
    expect(within(dialog).getByText('Enter your workspace passcode to remove the lock.')).toBeInTheDocument()
    await waitFor(() => expect(within(dialog).getByLabelText('Digit 1 of 4')).toHaveFocus())
    await user.keyboard('1111')
    expect(await within(dialog).findByText(/That passcode isn’t right/)).toBeInTheDocument()
    expect(store().index.files[BFS_NOTE_PATH]!.lock).toBeDefined()
    await waitFor(() => expect(within(dialog).getByLabelText('Digit 1 of 4')).toHaveFocus())
    await user.keyboard('2580')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(store().index.files[BFS_NOTE_PATH]!.lock).toBeUndefined()
  })

  it('locking the workspace locks an unlocked file again', async () => {
    await lockQuickly()
    renderPanel()
    act(() => store().setFileUnlocked(BFS_NOTE_PATH, true))
    expect(screen.getByTestId('lock-badge')).toHaveTextContent('Unlocked')
    act(() => store().setPrefs({ locked: true }))
    expect(screen.getByTestId('locked-preview')).toBeInTheDocument()
  })
})
