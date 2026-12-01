import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { hashFilePassword } from '@/lib/privacy/passcode'
import { useAppStore } from '@/lib/store'
import { LockSettings } from '@/features/privacy/LockSettings'
import { resetPrivacyTest } from '@/features/privacy/testing'

const NOTE = 'Algorithms/Notes/BFS_shortest_paths.pdf'
const HW = 'Inbox/HW3_solutions.pdf'
const store = () => useAppStore.getState()

describe('Settings › Lock screen › Locked files', () => {
  beforeEach(() => resetPrivacyTest())

  it('counts the locked files and locks every unlocked one again', async () => {
    const user = userEvent.setup()
    render(<LockSettings />)
    expect(
      screen.getByText('No file is locked with a password. Lock one from its panel or from the Library.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lock all again' })).toBeDisabled()

    const lock = await hashFilePassword('tulip-42', { iterations: 1000 })
    act(() => {
      store().setFileLock(NOTE, lock)
      store().setFileLock(HW, lock)
    })
    expect(screen.getByText('2 files locked with a password.')).toBeInTheDocument()
    act(() => store().setFileUnlocked(NOTE, true))
    expect(screen.getByText('2 files locked with a password, 1 unlocked in this tab.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Lock all again' }))
    expect(store().unlockedFiles.size).toBe(0)
    expect(screen.getByText('2 files locked with a password.')).toBeInTheDocument()
    expect(store().toasts.at(-1)?.message).toBe('Locked 1 file again.')
  })

  it('in Demo mode a private locked file is not counted, like everywhere else', async () => {
    const lock = await hashFilePassword('tulip-42', { iterations: 1000 })
    act(() => {
      store().setFileLock(NOTE, lock)
      store().setFileLock(HW, lock)
      store().setFilePrivate(HW, true)
      store().setDemoMode(true)
    })
    render(<LockSettings />)
    expect(screen.getByText('1 file locked with a password.')).toBeInTheDocument()
  })
})
