import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { workspace } from '@/lib/persist'
import { BFS_NOTE_PATH } from '@/lib/sample/datasets/course'
import { useAppStore } from '@/lib/store'
import { RelationshipPopover } from './RelationshipPopover'
import { hydrateSample } from './test-utils'

vi.mock('@/features/map', () => ({
  getNodeClientRect: vi.fn(() => null),
}))
vi.mock('@/lib/persist', () => ({
  workspace: {
    confirmLink: vi.fn(async () => {
      useAppStore.setState({ pendingLink: null, linking: null })
      return 1
    }),
  },
}))

beforeEach(async () => {
  await hydrateSample()
})

function open() {
  render(
    <MemoryRouter initialEntries={['/map/m_algorithms?concept=c_dijkstra']}>
      <RelationshipPopover />
    </MemoryRouter>,
  )
  act(() =>
    useAppStore.getState().proposeLink([{ status: 'inside', path: BFS_NOTE_PATH }], 'c_dijkstra', null),
  )
}

describe('RelationshipPopover', () => {
  it('renders nothing until a link is proposed', () => {
    render(
      <MemoryRouter>
        <RelationshipPopover />
      </MemoryRouter>,
    )
    expect(screen.queryByTestId('relationship-popover')).toBeNull()
  })

  it('confirming calls workspace.confirmLink with the chosen label', async () => {
    const user = userEvent.setup()
    open()
    expect(await screen.findByTestId('relationship-popover')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: 'related to' })).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Create connection' }))
    expect(workspace.confirmLink).toHaveBeenCalledWith('related to')
    expect(screen.queryByTestId('relationship-popover')).toBeNull()
  })

  it('a custom label is trimmed and sent as typed', async () => {
    const user = userEvent.setup()
    open()
    await user.click(await screen.findByRole('radio', { name: 'Custom label' }))
    await user.type(
      screen.getByRole('textbox', { name: 'Your relationship label' }),
      '  extends the idea of ',
    )
    await user.click(screen.getByRole('button', { name: 'Create connection' }))
    expect(workspace.confirmLink).toHaveBeenCalledWith('extends the idea of')
  })

  it('cancel leaves link mode without linking', async () => {
    const user = userEvent.setup()
    open()
    await user.click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(workspace.confirmLink).not.toHaveBeenCalled()
    expect(useAppStore.getState().pendingLink).toBeNull()
  })
})
