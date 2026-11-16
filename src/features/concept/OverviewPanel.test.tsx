import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { hydrateSample } from '@/features/linking/test-utils'
import { OverviewPanel } from './OverviewPanel'

vi.mock('@/features/map', () => ({
  startConnecting: vi.fn(),
  openEdgeEditor: vi.fn(),
  getNodeClientRect: vi.fn(() => null),
  useMapUi: { getState: () => ({ openEditor: vi.fn() }) },
}))
vi.mock('@/lib/persist', () => ({
  workspace: { importFiles: vi.fn(async () => []) },
}))

beforeEach(async () => {
  await hydrateSample()
})

function Search() {
  return <output data-testid="search">{useLocation().search}</output>
}

describe('OverviewPanel', () => {
  it('shows the plan 10 §4.6 copy and starts with BFS', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter initialEntries={['/map/m_algorithms']}>
        <OverviewPanel mapId="m_algorithms" />
        <Search />
      </MemoryRouter>,
    )
    expect(screen.getByText('Start with a concept')).toBeInTheDocument()
    expect(
      screen.getByText('Select a node to explore its files and see how the ideas connect.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Make room for understanding')).toBeInTheDocument()
    for (const line of [
      'Arrange your thinking',
      'Drag concepts to make the map yours.',
      'One file, many connections',
      'Drop a file onto any concept to link it.',
      'Keep the important things close',
      'Select a concept to fade unrelated ideas.',
      'Your knowledge. Your space.',
    ])
      expect(screen.getByText(line)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Explore BFS' }))
    expect(screen.getByTestId('search')).toHaveTextContent('?concept=c_bfs')
  })
})
