import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PASSCODE_ITERATIONS } from '@/lib/privacy/passcode'
import { useAppStore } from '@/lib/store'
import { BlurredPreview } from '@/features/privacy/BlurredPreview'
import { PasscodeDialog } from '@/features/privacy/PasscodeDialog'
import { givePasscode, prefs, resetPrivacyTest } from '@/features/privacy/testing'
import { usePrivacyShortcuts } from '@/features/privacy/usePrivacyShortcuts'

const lastToast = () => useAppStore.getState().toasts.at(-1)?.message
const focusDigit1 = () => waitFor(() => expect(screen.getByLabelText('Digit 1 of 4')).toHaveFocus())

describe('PasscodeDialog', () => {
  beforeEach(() => resetPrivacyTest())

  it('sets a passcode in two steps, starting again after a mismatch', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    render(<PasscodeDialog mode="set" open onOpenChange={onOpenChange} />)
    expect(screen.getByRole('dialog', { name: 'Set a passcode' })).toBeInTheDocument()
    expect(screen.getByText('Choose a 4-digit passcode')).toBeInTheDocument()
    expect(screen.getByText('Avoid 1234 or a birthday.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled() // step 1 never promises a save
    await focusDigit1()
    await user.keyboard('2580')
    expect(await screen.findByText('Enter it again')).toBeInTheDocument()
    await focusDigit1()
    await user.keyboard('2581')
    await user.click(screen.getByRole('button', { name: 'Save passcode' }))
    expect(await screen.findByText('Those didn’t match. Start again.')).toBeInTheDocument()
    expect(screen.getByText('Choose a 4-digit passcode')).toBeInTheDocument()
    expect(prefs().passcode).toBeNull()

    await focusDigit1()
    await user.keyboard('2580')
    await screen.findByText('Enter it again')
    await focusDigit1()
    await user.keyboard('2580{Enter}')
    await waitFor(() => expect(prefs().passcode).not.toBeNull(), { timeout: 5000 })
    expect(prefs().passcode).toMatchObject({ algo: 'PBKDF2-SHA-256', iterations: PASSCODE_ITERATIONS })
    expect(JSON.stringify(prefs())).not.toContain('2580')
    expect(lastToast()).toMatch(/^Passcode set\. Press .+ to lock\.$/)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('never overwrites a passcode that was set meanwhile (another tab)', async () => {
    const user = userEvent.setup()
    render(<PasscodeDialog mode="set" open onOpenChange={() => {}} />)
    await givePasscode('1111')
    const before = prefs().passcode
    await focusDigit1()
    await user.keyboard('2580')
    await screen.findByText('Enter it again')
    await focusDigit1()
    await user.keyboard('2580{Enter}')
    expect(await screen.findByText(/A passcode is already set/)).toBeInTheDocument()
    expect(prefs().passcode).toBe(before)
  })

  it('removes the passcode only with the current code', async () => {
    await givePasscode('2580')
    const user = userEvent.setup()
    render(<PasscodeDialog mode="remove" open onOpenChange={() => {}} />)
    await focusDigit1()
    await user.keyboard('0000')
    expect(await screen.findByText(/4 tries left/)).toBeInTheDocument()
    expect(prefs().passcode).not.toBeNull()
    await focusDigit1()
    await user.keyboard('2580')
    await waitFor(() => expect(prefs().passcode).toBeNull())
    expect(lastToast()).toBe('Passcode removed. The app will no longer lock.')
  })
})

describe('BlurredPreview', () => {
  it('never puts the note’s words in the DOM', () => {
    render(<BlurredPreview text={'Midterm worries: ask Prof. Lee about recursion\nsecond line'} />)
    const figure = screen.getByRole('img', { name: /preview is hidden in Demo mode/ })
    expect(figure).toHaveAttribute('data-blurred', 'true')
    expect(document.body.textContent).not.toMatch(/Midterm|worries|recursion|Lee/)
  })
})

describe('usePrivacyShortcuts', () => {
  beforeEach(() => resetPrivacyTest())
  const press = () =>
    act(() => void fireEvent.keyDown(window, { key: 'L', shiftKey: true, metaKey: true, ctrlKey: true }))

  it('sends you to Settings › Lock screen when no passcode is set', () => {
    renderHook(() => usePrivacyShortcuts())
    press()
    expect(prefs().locked).toBe(false)
    expect(window.location.hash).toBe('#/settings/lock')
    expect(lastToast()).toBe('Set a passcode first.')
  })

  it('locks the password-locked files opened in this tab again, even without a passcode', () => {
    act(() => useAppStore.getState().setFileUnlocked('Notes/a.pdf', true))
    renderHook(() => usePrivacyShortcuts())
    press()
    expect(useAppStore.getState().unlockedFiles.size).toBe(0)
  })

  it('locks with ⌘⇧L / Ctrl+Shift+L when a passcode is set', async () => {
    await givePasscode('2580')
    renderHook(() => usePrivacyShortcuts())
    press()
    expect(prefs().locked).toBe(true)
  })
})
