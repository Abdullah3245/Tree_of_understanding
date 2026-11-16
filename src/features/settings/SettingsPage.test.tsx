import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { givePasscode, prefs, resetPrivacyTest } from '@/features/privacy/testing'
import { markFiles } from '@/lib/privacy/actions'
import { selectView, useAppStore } from '@/lib/store'
import { act } from '@testing-library/react'
import { SettingsPage } from '@/features/settings/SettingsPage'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="settings/:section?" element={<SettingsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('SettingsPage', () => {
  beforeEach(() => resetPrivacyTest())

  it('shows "Demo Student" read-only in the name field while Demo mode is on', () => {
    resetPrivacyTest({ demoMode: true })
    renderAt('/settings/profile')
    const name = screen.getByLabelText('Your name')
    expect(name).toHaveValue('Demo Student')
    expect(name).toHaveAttribute('readonly')
    expect(screen.getByText('Turn Demo mode off to change your name.')).toBeInTheDocument()
    expect(document.body.textContent).not.toContain('Jimmy')
  })

  it('asks for the passcode before Demo mode turns off, and stays on after a wrong code', async () => {
    resetPrivacyTest({ demoMode: true })
    await givePasscode('2580')
    const user = userEvent.setup()
    renderAt('/settings/demo')
    await user.click(screen.getByRole('switch', { name: 'Demo mode' }))
    const dialog = await screen.findByRole('dialog', { name: 'Turn Demo mode off' })
    expect(dialog).toHaveTextContent('Enter your passcode to show private files.')
    await waitFor(() => expect(screen.getByLabelText('Digit 1 of 4')).toHaveFocus())
    await user.keyboard('1111')
    expect(await screen.findByText(/4 tries left/)).toBeInTheDocument()
    expect(prefs().demoMode).toBe(true)
  })

  it('lists the files marked as personal notes, each with Unmark, above the suggestions', async () => {
    const user = userEvent.setup()
    const file = selectView(useAppStore.getState()).files.find((f) => !f.note)!
    act(() => markFiles([file.path], 'note', true))
    const notes = () => selectView(useAppStore.getState()).files.filter((f) => f.note).length
    const n = notes()
    expect(n).toBeGreaterThan(0)
    renderAt('/settings/demo')
    expect(screen.getByText(`Personal notes (${n})`)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: `Unmark ${file.name} as a personal note` }))
    expect(notes()).toBe(n - 1)
    expect(screen.getByText(`Personal notes (${n - 1})`)).toBeInTheDocument()
  })

  it('counts the files Demo mode leaves visible on the Folder page, as every other surface does', () => {
    const file = selectView(useAppStore.getState()).files[0]!
    act(() => markFiles([file.path], 'private', true))
    act(() => useAppStore.getState().setDemoMode(true))
    const visible = selectView(useAppStore.getState()).files.filter((f) => !f.missing).length
    expect(visible).toBeLessThan(useAppStore.getState().scan.files.length)
    renderAt('/settings/folder')
    expect(screen.getByText(new RegExp(`^${visible} files`))).toBeInTheDocument()
  })

  it('saves "This computer only" off and says that nothing is uploaded', async () => {
    const user = userEvent.setup()
    renderAt('/settings/sync')
    const sync = screen.getByRole('switch', { name: 'This computer only' })
    expect(sync).toBeChecked()
    await user.click(sync)
    expect(prefs().thisComputerOnly).toBe(false)
    expect(screen.getByText(/nothing is uploaded and nothing changes/)).toBeInTheDocument()
  })

  it('shows the network summary with nothing sent anywhere else', () => {
    renderAt('/settings/network')
    expect(screen.getByText(/0 anywhere else/)).toBeInTheDocument()
    expect(document.querySelector('[data-network-panel] [data-state="ok"]')).not.toBeNull()
    expect(screen.getByRole('heading', { level: 2, name: 'Network' })).toHaveFocus()
  })
})
