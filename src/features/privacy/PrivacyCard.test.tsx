import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { PrivacyCard } from '@/features/privacy/PrivacyCard'
import { PrivacyStatusButton } from '@/features/privacy/PrivacyStatusButton'
import { prefs, resetPrivacyTest } from '@/features/privacy/testing'

const renderCard = () =>
  render(
    <MemoryRouter>
      <PrivacyCard />
      <PrivacyStatusButton />
    </MemoryRouter>,
  )

describe('PrivacyCard', () => {
  beforeEach(() => resetPrivacyTest())

  it('says "Demo mode is off" / "Files stay on this computer" and links to Settings › Demo mode', () => {
    renderCard()
    expect(screen.getByRole('link', { name: 'Demo mode is off' })).toHaveAttribute('href', '/settings/demo')
    expect(screen.getByText('Files stay on this computer')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'This computer only' })).toBeInTheDocument()
  })

  it('turns Demo mode on in place and then says so on the card and in the status bar', async () => {
    const user = userEvent.setup()
    renderCard()
    await user.click(screen.getByRole('switch', { name: 'Demo mode' }))
    expect(prefs().demoMode).toBe(true)
    expect(screen.getByRole('link', { name: 'Demo mode is on' })).toBeInTheDocument()
    expect(screen.getByText('Private files are hidden')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Demo mode on' })).toHaveAttribute('href', '/settings/demo')
  })
})
