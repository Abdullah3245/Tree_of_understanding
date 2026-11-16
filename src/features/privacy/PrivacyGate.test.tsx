import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { lockNow } from '@/lib/privacy/lock'
import { PrivacyGate } from '@/features/privacy/PrivacyGate'
import { givePasscode, prefs, resetPrivacyTest } from '@/features/privacy/testing'

const SECRET = 'BFS_shortest_paths.pdf in Algorithms'

function App() {
  return (
    <PrivacyGate>
      <main>{SECRET}</main>
    </PrivacyGate>
  )
}

describe('PrivacyGate', () => {
  beforeEach(async () => {
    resetPrivacyTest()
    await givePasscode('2580')
    document.title = 'Algorithms · Tree of Understanding'
    window.history.replaceState(null, '', '#/map/m_algorithms?concept=c_bfs')
    act(() => void lockNow())
  })

  it('renders nothing of the app behind the lock, under a generic title', () => {
    render(<App />)
    expect(screen.getByRole('dialog', { name: 'This workspace is locked.' })).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('BFS_shortest_paths')
    expect(document.body.textContent).not.toContain('Algorithms')
    expect(document.title).toBe('Locked · Tree of Understanding')
    expect(window.location.hash).toBe('#/')
  })

  it('sends any address reached while locked back to #/', () => {
    render(<App />)
    act(() => {
      window.history.replaceState(null, '', '#/map/x?file=y')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })
    expect(window.location.hash).toBe('#/')
  })

  it('brings the app and its address back after unlocking', async () => {
    render(<App />)
    const user = userEvent.setup()
    await waitFor(() => expect(screen.getByLabelText('Digit 1 of 4')).toHaveFocus())
    await user.keyboard('2580')
    expect(await screen.findByText(SECRET)).toBeInTheDocument()
    expect(prefs().locked).toBe(false)
    expect(window.location.hash).toBe('#/map/m_algorithms?concept=c_bfs')
    expect(document.title).toBe('Algorithms · Tree of Understanding')
  })
})
