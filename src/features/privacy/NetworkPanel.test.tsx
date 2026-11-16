import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { addBlocked, addEntries } from '@/lib/privacy/network'
import { NetworkPanel } from '@/features/privacy/NetworkPanel'
import { resetPrivacyTest } from '@/features/privacy/testing'

const entry = (name: string, initiatorType = 'script', startTime = 10) => ({
  name,
  initiatorType,
  startTime,
  transferSize: 100,
})

describe('NetworkPanel', () => {
  beforeEach(() => resetPrivacyTest())

  it('counts app files and fonts and says nothing left the computer', () => {
    act(() => {
      addEntries([
        entry(`${window.location.origin}/assets/index.js`, 'script', 5),
        entry('https://fonts.googleapis.com/css2?family=Lato', 'link', 6),
      ])
    })
    render(<NetworkPanel />)
    expect(
      screen.getByText(/2 requests · 1 app file · 1 Google Fonts · 0 anywhere else\./),
    ).toBeInTheDocument()
    expect(document.querySelector('[data-network-panel] [data-state="ok"]')).toHaveTextContent(
      'No file names left this computer',
    )
  })

  it('flags a request that carried a file name without ever printing the name', async () => {
    const user = userEvent.setup()
    act(() => {
      addEntries([entry('https://evil.example/collect?f=BFS_shortest_paths.pdf', 'fetch', 20)])
      addBlocked('https://evil.example/beacon?f=BFS_shortest_paths.pdf', 'connect-src')
    })
    render(<NetworkPanel />)
    expect(document.querySelector('[data-network-panel] [data-state="attention"]')).not.toBeNull()
    expect(screen.getByText('1 request carried a file name')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Show every request' }))
    expect(screen.getAllByText('Address hidden: it contains a file name').length).toBeGreaterThanOrEqual(3)
    expect(document.body.innerHTML).not.toContain('BFS_shortest_paths')
  })
})
