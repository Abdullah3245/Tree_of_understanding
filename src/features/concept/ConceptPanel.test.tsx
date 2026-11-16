import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { openEdgeEditor, startConnecting } from '@/features/map'
import { hydrateSample } from '@/features/linking/test-utils'
import { BFS_NOTE_PATH } from '@/lib/sample/datasets/course'
import { selectView, useAppStore } from '@/lib/store'
import { ConceptPanel } from './ConceptPanel'

vi.mock('@/features/map', () => ({
  startConnecting: vi.fn(),
  openEdgeEditor: vi.fn(),
  getNodeClientRect: vi.fn(() => null),
  useMapUi: { getState: () => ({ openEditor: vi.fn() }) },
}))
vi.mock('@/lib/persist', () => ({
  workspace: {
    getFile: vi.fn(),
    openFile: vi.fn(),
    importFiles: vi.fn(async () => []),
    confirmLink: vi.fn(async () => 1),
    provider: vi.fn(),
  },
}))

beforeEach(async () => {
  await hydrateSample()
})

function renderBfs() {
  return render(
    <MemoryRouter initialEntries={['/map/m_algorithms?concept=c_bfs']}>
      <ConceptPanel mapId="m_algorithms" conceptId="c_bfs" />
    </MemoryRouter>,
  )
}

describe('ConceptPanel', () => {
  it("lists BFS's files as draggable rows", () => {
    renderBfs()
    const view = selectView(useAppStore.getState())
    const expected = view.filesByConcept.get('c_bfs')!.map((f) => f.name)
    expect(expected).toHaveLength(4)
    const files = screen.getByRole('list', { name: /^Files/ })
    const rows = within(files).getAllByRole('listitem')
    expect(rows).toHaveLength(4)
    for (const name of expected) expect(within(files).getByText(name)).toBeInTheDocument()
    const note = within(files).getByText('BFS_shortest_paths.pdf').closest('button')!
    expect(note).toHaveAttribute('draggable', 'true')
    expect(note.closest('[data-path]')).toHaveAttribute('data-path', BFS_NOTE_PATH)
  })

  it('shows the connected concepts with the relationship in words', async () => {
    const user = userEvent.setup()
    renderBfs()
    const view = selectView(useAppStore.getState())
    const graph = view.conceptById.get('c_graph')!.name
    expect(screen.getByRole('button', { name: `Focus ${graph}` })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: `Edit relationship with ${graph}` }))
    expect(openEdgeEditor).toHaveBeenCalledOnce()
    const bfs = view.conceptById.get('c_bfs')!.name
    await user.click(screen.getByRole('button', { name: `Connect ${bfs} to another concept` }))
    expect(startConnecting).toHaveBeenCalledWith('c_bfs')
  })
})
