import { useState } from 'react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BFS_NOTE_PATH } from '@/lib/sample/datasets/course'
import { useAppStore } from '@/lib/store'
import { ConceptPicker } from './ConceptPicker'
import { useLinkFx } from './linkFx'
import { hydrateSample } from './test-utils'

beforeEach(async () => {
  Element.prototype.scrollIntoView ??= vi.fn() // jsdom has no layout
  await hydrateSample()
  useLinkFx.setState({ trigger: null, source: null, flight: null })
})

function Harness() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Pick
      </button>
      <ConceptPicker open={open} onOpenChange={setOpen} paths={[BFS_NOTE_PATH]} />
    </>
  )
}

describe('ConceptPicker', () => {
  it('picking a concept proposes the link (relationship popover, centred)', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Pick' }))
    const search = await screen.findByRole('combobox', { name: 'Find target concept' })
    await user.type(search, 'Dijkstra')
    await user.keyboard('{Enter}')
    expect(useAppStore.getState().pendingLink).toEqual({
      files: [{ status: 'inside', path: BFS_NOTE_PATH }],
      conceptId: 'c_dijkstra',
      anchor: null,
    })
  })

  it('lists the preferred (suggested) concepts first, once, and Enter picks the best one', async () => {
    const user = userEvent.setup()
    render(
      <ConceptPicker
        open
        onOpenChange={() => undefined}
        paths={[BFS_NOTE_PATH]}
        preferred={['c_dijkstra', 'c_greedy']}
      />,
    )
    const groups = await screen.findAllByRole('group')
    expect(groups[0]).toHaveAccessibleName('Suggested from the file’s text')
    const options = within(groups[0]!).getAllByRole('option')
    expect(options.map((o) => o.getAttribute('data-option-id'))).toEqual(['c_dijkstra', 'c_greedy'])
    expect(document.querySelectorAll('[data-option-id="c_dijkstra"]')).toHaveLength(1)
    await user.keyboard('{Enter}')
    expect(useAppStore.getState().pendingLink?.conceptId).toBe('c_dijkstra')
  })

  it('shows concepts the file is already in as disabled', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Pick' }))
    await user.type(await screen.findByRole('combobox', { name: 'Find target concept' }), 'BFS')
    expect(screen.getByRole('option', { name: /BFS/ })).toHaveAttribute('aria-disabled', 'true')
  })

  it('closing without a pick returns focus to the opener and links nothing', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const opener = screen.getByRole('button', { name: 'Pick' })
    await user.click(opener)
    await screen.findByRole('dialog', { name: 'Choose a concept.' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(opener).toHaveFocus())
    expect(useAppStore.getState().pendingLink).toBeNull()
    expect(useLinkFx.getState().trigger).toBeNull()
  })
})
