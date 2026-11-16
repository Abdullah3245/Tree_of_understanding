import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { LockScreen } from '@/features/privacy/LockScreen'
import { givePasscode, prefs, resetPrivacyTest } from '@/features/privacy/testing'

const TITLE = 'This workspace is locked.'
const digit = (n: number) => screen.getByLabelText(`Digit ${n} of 4`)
const lockDialog = () => screen.getByRole('dialog', { name: TITLE })

async function renderLocked() {
  resetPrivacyTest({ locked: true })
  await givePasscode('2580')
  render(<LockScreen />)
  await waitFor(() => expect(digit(1)).toHaveFocus())
}

describe('LockScreen', () => {
  beforeEach(async () => {
    await renderLocked()
  })

  it('ignores Escape pressed on the window or the document', () => {
    for (const target of [window, document]) {
      const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      act(() => void target.dispatchEvent(event))
      expect(event.defaultPrevented).toBe(true)
    }
    expect(lockDialog()).toBeInTheDocument()
    expect(prefs().locked).toBe(true)
  })

  it('stays put when the backdrop is pressed or clicked, and keeps focus in the card', () => {
    const root = lockDialog()
    fireEvent.pointerDown(root)
    fireEvent.click(root)
    expect(lockDialog()).toBeInTheDocument()
    expect(root.contains(document.activeElement)).toBe(true)
    expect(digit(1)).toHaveFocus()
  })

  it('never lets a mouse press on the backdrop or the card text take focus out of the boxes', () => {
    const press = (target: Element) => {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      act(() => void target.dispatchEvent(event))
      return event.defaultPrevented
    }
    expect(press(lockDialog())).toBe(true)
    expect(press(screen.getByRole('heading', { level: 1, name: TITLE }))).toBe(true)
    expect(press(screen.getByRole('button', { name: 'Forgot passcode?' }))).toBe(false)
    expect(press(digit(2))).toBe(false)
  })

  it('traps Tab: from "Forgot passcode?" to digit 1, and Shift+Tab back', () => {
    const forgot = screen.getByRole('button', { name: 'Forgot passcode?' })
    act(() => forgot.focus())
    fireEvent.keyDown(forgot, { key: 'Tab' })
    expect(digit(1)).toHaveFocus()
    fireEvent.keyDown(digit(1), { key: 'Tab', shiftKey: true })
    expect(forgot).toHaveFocus()
  })

  it('says how many tries are left after a wrong code', async () => {
    const user = userEvent.setup()
    await user.keyboard('1111')
    expect(await screen.findByText(/4 tries left/)).toBeInTheDocument()
    expect(prefs().locked).toBe(true)
    await waitFor(() => expect(digit(1)).toHaveFocus())
    expect(digit(1)).toHaveValue('')
  })

  it('unlocks with the right code', async () => {
    const user = userEvent.setup()
    await user.keyboard('2580')
    await waitFor(() => expect(prefs().locked).toBe(false))
  })

  it('waits 30 seconds after 5 wrong codes, with the inputs disabled', async () => {
    const user = userEvent.setup()
    for (const left of [4, 3, 2, 1]) {
      await user.keyboard('1111')
      expect(await screen.findByText(new RegExp(`${left} tr(y|ies) left`))).toBeInTheDocument()
      await waitFor(() => expect(digit(1)).toHaveFocus())
    }
    await user.keyboard('1111')
    expect(await screen.findByText(/Try again in 0:30/)).toBeInTheDocument()
    for (const n of [1, 2, 3, 4]) expect(digit(n)).toBeDisabled()
    expect(prefs().locked).toBe(true)
  })
})
