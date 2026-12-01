// e2e/file-lock.spec.ts — "Lock with password" for one file: an IN-APP lock (R4: the file is never changed). The lock
// survives a reload (it lives in the index), a wrong password is refused, the right one shows the preview for this
// tab only without writing anything, "Lock again" hides it, and "Remove lock" takes the password.
import type { Page } from '@playwright/test'
import { NOTE } from './support/data'
import { gotoApp, waitForApp } from './support/app'
import { expect, test } from './support/fixtures'
import { idbGet } from './support/idb'

const PASSWORD = 'tulip-42'
const panelUrl = `/library/all?file=${encodeURIComponent(NOTE.path)}`

interface StoredLock {
  v: number
  salt: string
  hash: string
  iterations: number
}
type Stored = { index: { updatedAt: string; files: Record<string, { lock?: StoredLock }> } }
const storedIndex = async (page: Page) => (await idbGet<Stored>(page, 'indexes', 'sample'))?.index

const panel = (page: Page) => page.getByTestId('file-panel')
const preview = (page: Page) => page.getByTestId('file-preview')

test('lock BFS_shortest_paths.pdf, reload, fail once, unlock, lock again, remove the lock', async ({
  page,
}) => {
  test.setTimeout(60_000)
  await gotoApp(page, panelUrl)
  await expect(panel(page).getByRole('heading', { level: 2, name: NOTE.name })).toBeVisible()
  await expect(preview(page).getByText(NOTE.phrase)).toBeVisible({ timeout: 10_000 })

  // Lock it
  await panel(page).getByRole('button', { name: 'Lock with password…' }).click()
  const lockDialog = page.getByRole('dialog', { name: 'Lock with a password' })
  await expect(
    lockDialog.getByText(
      'Locks the file inside Tree of Understanding. The file on your computer is not changed.',
    ),
  ).toBeVisible()
  await lockDialog.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await lockDialog.getByLabel('Enter it again').fill(PASSWORD)
  await lockDialog.getByRole('button', { name: 'Lock file' }).click()
  await expect(lockDialog).toBeHidden({ timeout: 10_000 }) // PBKDF2, 600 000 rounds
  await expect(page.getByTestId('locked-preview')).toBeVisible()
  await expect(preview(page).getByText(NOTE.phrase)).toHaveCount(0)

  // The index holds a salted hash, never the password
  await expect
    .poll(async () => (await storedIndex(page))?.files[NOTE.path]?.lock?.iterations, { timeout: 5_000 })
    .toBe(600_000)
  const stored = JSON.stringify(await storedIndex(page))
  expect(stored).not.toContain(PASSWORD)

  // Reload: still locked, name and type still showing, Open refused
  await page.reload()
  await waitForApp(page)
  await expect(panel(page).getByRole('heading', { level: 2, name: NOTE.name })).toBeVisible()
  await expect(panel(page).getByText(/^File · PDF/)).toBeVisible()
  await expect(page.getByTestId('lock-badge')).toHaveText('Locked')
  await expect(page.getByTestId('locked-preview')).toBeVisible()
  await expect(page.getByText(NOTE.phrase)).toHaveCount(0)
  await expect(panel(page).getByRole('button', { name: 'Open', exact: true })).toHaveAttribute(
    'aria-disabled',
    'true',
  )

  // A wrong password is refused
  const before = (await storedIndex(page))?.updatedAt
  await preview(page).getByRole('button', { name: 'Unlock' }).click()
  const unlockDialog = page.getByRole('dialog', { name: 'Unlock file' })
  const field = unlockDialog.getByLabel('Password', { exact: true })
  await expect(field).toBeFocused()
  await field.fill('not-the-one')
  await field.press('Enter')
  await expect(unlockDialog.getByText(/That password isn’t right\. 4 tries left/)).toBeVisible({
    timeout: 10_000,
  })
  await expect(page.getByTestId('locked-preview')).toBeVisible()

  // The right one shows the preview, for this tab only, writing nothing
  await field.fill(PASSWORD)
  await field.press('Enter')
  await expect(unlockDialog).toBeHidden({ timeout: 10_000 })
  await expect(preview(page).getByText(NOTE.phrase)).toBeVisible({ timeout: 10_000 })
  await expect(page.getByTestId('lock-badge')).toHaveText('Unlocked')
  expect((await storedIndex(page))?.updatedAt).toBe(before)

  // Lock again
  await preview(page).getByRole('button', { name: 'Lock again' }).click()
  await expect(page.getByTestId('locked-preview')).toBeVisible()
  await expect(page.getByText(NOTE.phrase)).toHaveCount(0)

  // Remove the lock with its password
  await panel(page).getByRole('button', { name: 'Remove lock…' }).click()
  const removeDialog = page.getByRole('dialog', { name: 'Remove lock' })
  await removeDialog.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await removeDialog.getByRole('button', { name: 'Remove lock' }).click()
  await expect(removeDialog).toBeHidden({ timeout: 10_000 })
  await expect(panel(page).getByRole('button', { name: 'Lock with password…' })).toBeVisible()
  await expect(preview(page).getByText(NOTE.phrase)).toBeVisible({ timeout: 10_000 })
  await expect.poll(async () => (await storedIndex(page))?.files[NOTE.path]?.lock).toBeUndefined()
})
