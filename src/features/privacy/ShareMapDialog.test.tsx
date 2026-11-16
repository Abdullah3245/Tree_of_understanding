import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/lib/store'
import { ShareMapDialog } from '@/features/privacy/ShareMapDialog'
import { resetPrivacyTest } from '@/features/privacy/testing'

const share = () => useAppStore.getState().index.maps.find((m) => m.id === 'm_algorithms')?.share

describe('ShareMapDialog', () => {
  beforeEach(() => resetPrivacyTest())
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'clipboard')
  })

  it('saves the share settings with a 12-character token and says no server is involved', async () => {
    const user = userEvent.setup()
    render(<ShareMapDialog mapId="m_algorithms" open onOpenChange={() => {}} />)
    expect(screen.getByRole('dialog', { name: 'Share Algorithms' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copy link' })).toBeDisabled()
    await user.click(screen.getByRole('switch', { name: 'Share this map' }))
    expect(share()?.enabled).toBe(true)
    expect(share()?.token).toMatch(/^\S{12}$/)
    expect(screen.getByText(/no server receives it/)).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /My class/ }))
    expect(share()?.audience).toBe('class')
  })

  it('copies the #/map/…?share= link to the clipboard', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn(async (_text: string) => {})
    render(<ShareMapDialog mapId="m_algorithms" open onOpenChange={() => {}} />)
    await user.click(screen.getByRole('switch', { name: 'Share this map' }))
    // user-event installs its own clipboard stub on setup(); replace it after that.
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    await user.click(screen.getByRole('button', { name: 'Copy link' }))
    const token = share()!.token
    expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/#\/map\/m_algorithms\?share=/))
    expect(writeText.mock.calls[0]![0]).toMatch(new RegExp(`#/map/m_algorithms\\?share=${token}$`))
    expect(useAppStore.getState().toasts.at(-1)?.message).toBe('Link copied.')
  })
})
