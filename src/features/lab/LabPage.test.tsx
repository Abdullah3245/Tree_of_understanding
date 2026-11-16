import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type * as AdaptersModule from '@/features/lab/adapters'

// The workspace controller and the adapters are stubbed: this test is about the page, not the checks (checks.test.ts).
const openSample = vi.fn(() => Promise.resolve())
vi.mock('@/lib/persist', () => ({
  workspace: {
    openSample,
    openFolder: vi.fn(() => Promise.resolve('cancelled')),
    provider: () => {
      throw new Error('no provider in this test')
    },
    flush: () => Promise.resolve(),
  },
}))
vi.mock('@/features/lab/adapters', async (importOriginal) => ({
  ...(await importOriginal<typeof AdaptersModule>()),
  labAdapters: {
    search: () => Promise.resolve([]),
    indexStatus: () => ({ state: 'ready', indexed: 0, total: 0 }),
    reindex: () => Promise.resolve(),
    suggest: () => Promise.resolve(null),
    focusSet: () => new Set(),
    folderRows: () => [],
  },
}))

const { LabPage } = await import('@/features/lab')
const { CHECKS } = await import('@/features/lab/checks')
const { useLabStore } = await import('@/features/lab/labStore')

const renderLab = () =>
  render(
    <MemoryRouter>
      <LabPage />
    </MemoryRouter>,
  )

describe('LabPage', () => {
  beforeEach(() => {
    useLabStore.getState().clear()
    openSample.mockClear()
  })

  it('renders one card per check, all idle', () => {
    const { container } = renderLab()
    expect(screen.getByRole('heading', { level: 1, name: 'Requirement lab' })).toBeInTheDocument()
    const cards = container.querySelectorAll('[data-testid^="lab-check-"]')
    expect(cards).toHaveLength(CHECKS.length)
    expect(cards).toHaveLength(13)
    for (const card of cards) expect(card).toHaveAttribute('data-status', 'idle')
  })

  it('"Run all checks" leaves no card idle', async () => {
    const { container } = renderLab()
    fireEvent.click(screen.getByRole('button', { name: 'Run all checks' }))
    await waitFor(
      () => {
        expect(useLabStore.getState().runningAll).toBe(false)
        expect(container.querySelectorAll('[data-status="idle"], [data-status="running"]')).toHaveLength(0)
      },
      { timeout: 20_000 },
    )
    expect(screen.getByRole('button', { name: 'Download report' })).toBeEnabled()
  }, 30_000)

  it('"Load scale data set" opens the scale sample once', async () => {
    renderLab()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Load scale data set' }))
    })
    expect(openSample).toHaveBeenCalledTimes(1)
    expect(openSample).toHaveBeenCalledWith('scale')
  })
})
