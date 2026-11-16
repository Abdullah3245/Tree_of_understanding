import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MotionGlobalConfig } from 'motion/react'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ConnectionBanner } from '@/app/ConnectionBanner'
import { hydrateStarter } from '@/app/testing'
import { workspace } from '@/lib/persist'
import { useAppStore } from '@/lib/store'

type AppState = ReturnType<typeof useAppStore.getState>

vi.mock('@/lib/persist', () => ({
  workspace: {
    reconnect: vi.fn(async () => 'connected'),
    openFolder: vi.fn(async () => 'opened'),
  },
}))

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
})

beforeEach(() => {
  hydrateStarter()
  vi.mocked(workspace.reconnect).mockClear()
  vi.mocked(workspace.openFolder).mockClear()
})

type Patch = Partial<Pick<AppState, 'connection' | 'readOnly'>>
const asFolder = (patch: Patch = {}) =>
  act(() => useAppStore.setState({ source: { id: 'folder', kind: 'folder', name: 'School' }, ...patch }))

describe('ConnectionBanner', () => {
  it('shows nothing while the folder is connected', () => {
    asFolder({ connection: 'connected' })
    const { container } = render(<ConnectionBanner />)
    expect(container).toBeEmptyDOMElement()
  })

  it('asks to reconnect and calls the workspace inside the click', async () => {
    const user = userEvent.setup()
    asFolder({ connection: 'needs-permission' })
    render(<ConnectionBanner />)
    expect(
      screen.getByText("Reconnect School to see changes on disk. You're viewing the last saved copy."),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Reconnect' }))
    expect(workspace.reconnect).toHaveBeenCalledTimes(1)
  })

  it('offers both ways back when access was denied', async () => {
    const user = userEvent.setup()
    asFolder({ connection: 'denied' })
    render(<ConnectionBanner />)
    expect(screen.getByText('Access to School was not allowed.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Choose folder again' }))
    expect(workspace.openFolder).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })

  it('says why when "Choose folder again" cannot read the folder', async () => {
    const user = userEvent.setup()
    asFolder({ connection: 'missing' })
    vi.mocked(workspace.openFolder).mockRejectedValueOnce(new DOMException('gone', 'NotFoundError'))
    render(<ConnectionBanner />)
    await user.click(screen.getByRole('button', { name: 'Choose folder again' }))
    await vi.waitFor(() =>
      expect(
        useAppStore
          .getState()
          .toasts.some((t) => t.kind === 'error' && /Couldn't open that folder/.test(t.message)),
      ).toBe(true),
    )
  })

  it('shows one banner at a time, the most urgent first', () => {
    asFolder({ connection: 'missing', readOnly: true })
    act(() => useAppStore.setState((s) => ({ scan: { ...s.scan, truncated: true } })))
    render(<ConnectionBanner />)
    expect(screen.getByText('School was moved or renamed.')).toBeInTheDocument()
    expect(screen.queryByText('Open in another tab — read-only here.')).toBeNull()
    expect(screen.queryByText('Showing the first 20,000 files.')).toBeNull()
  })

  it('falls back to the read-only notice, then the truncated listing', () => {
    act(() => useAppStore.setState((s) => ({ readOnly: true, scan: { ...s.scan, truncated: true } })))
    const { unmount } = render(<ConnectionBanner />)
    expect(screen.getByText('Open in another tab — read-only here.')).toBeInTheDocument()
    unmount()
    act(() => useAppStore.setState({ readOnly: false }))
    render(<ConnectionBanner />)
    expect(screen.getByText('Showing the first 20,000 files.')).toBeInTheDocument()
  })

  it('never shows a permission banner for the sample workspace', () => {
    act(() => useAppStore.setState({ connection: 'needs-permission' }))
    const { container } = render(<ConnectionBanner />)
    expect(container).toBeEmptyDOMElement()
  })
})
