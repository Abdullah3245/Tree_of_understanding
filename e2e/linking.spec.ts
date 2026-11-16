// e2e/linking.spec.ts — R7: link a file by dragging it from the panel, from the Folders tree and from Finder, by link
// mode with the mouse, and by keyboard alone (plan 30 §14 test 4, PLAN D7 names, D26 focus order).
// Lesson from the lab: assert the highlight INSIDE the hover callback, not after the drop (targets re-render).
import { NOTE } from './support/data'
import { expandAllFolders, fileButton, gotoApp, schoolPath, visibleFileRowNotIn } from './support/app'
import { dragOnto, dropOsFiles } from './support/drag'
import { expect, test } from './support/fixtures'

const OUTSIDE = 'Downloads/HW3_solutions.pdf'

test.beforeEach(async ({ page }) => {
  await gotoApp(page, '/map/m_algorithms?concept=c_bfs')
  await expect(fileButton(page, NOTE.name)).toBeVisible()
})

test('(a) panel row → node: the node lights up while hovered and the link dialog opens', async ({ page }) => {
  const source = fileButton(page, NOTE.name)
  const target = page.locator('[data-concept-name="Dijkstra"]')
  await dragOnto(page, source, target, async () => {
    await expect(target).toHaveAttribute('data-drop-target', 'true')
  })
  const dialog = page.getByRole('dialog', { name: 'Link to Dijkstra' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(dialog).toBeHidden()
})

test('(b) Folders file row → folder row: the folder lights up and the link is made', async ({ page }) => {
  await gotoApp(page, '/map/m_algorithms?view=folders')
  await expandAllFolders(page)
  const folder = page.locator('[data-row-kind="folder"][data-concept-id="c_greedy"]')
  // the tree is virtual: drag a file row that is on screen together with the Greedy folder
  const source = await visibleFileRowNotIn(page, 'c_greedy')
  await dragOnto(page, source, folder, async () => {
    await expect(folder).toHaveAttribute('data-drop-target', 'true')
  })
  const dialog = page.getByRole('dialog', { name: 'Link to Greedy' })
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Create connection' }).click()
  await expect(page.getByText(/^Linked to Greedy/).first()).toBeVisible()
})

test('(c) Finder → node: a file from outside the folder is imported once, never twice', async ({ page }) => {
  // Round 1 imports the outside file into Inbox/ and links it to Dijkstra. Round 2 drops the same file again, onto
  // Greedy: it is now recognised as the Inbox copy (fingerprint), so the dialog no longer says "is outside" and no
  // second copy is made. (Dropping it on Dijkstra again would only say "already connected", by design.)
  for (const name of ['Dijkstra', 'Greedy']) {
    const target = page.locator(`[data-concept-name="${name}"]`)
    await dropOsFiles(page, target, [schoolPath(OUTSIDE)], async () => {
      await expect(target).toHaveAttribute('data-drop-target', 'true')
    })
    const dialog = page.getByRole('dialog', { name: `Link to ${name}` })
    await expect(dialog).toBeVisible()
    if (name === 'Dijkstra') await expect(dialog).toContainText('is outside')
    else await expect(dialog).not.toContainText('is outside')
    await dialog.getByRole('button', { name: 'Create connection' }).click()
    await expect(dialog).toBeHidden()
  }
  await gotoApp(page, '/library/all')
  await page.getByRole('searchbox', { name: 'Search files' }).fill('HW3_solutions')
  await expect(page.locator('[data-path$="HW3_solutions.pdf"]')).toHaveCount(2) // Downloads/ original + one import
  await expect(page.locator('[data-path="Inbox/HW3_solutions.pdf"]')).toHaveCount(1)
})

test('(d) link mode with the mouse', async ({ page }) => {
  await fileButton(page, NOTE.name).click()
  await page.getByRole('button', { name: 'Link to another concept' }).click()
  await expect(page.getByRole('heading', { name: 'Choose a concept' })).toBeVisible()
  await page.getByRole('button', { name: 'Link file to Greedy' }).click()
  await expect(page.getByRole('dialog', { name: 'Link to Greedy' })).toBeVisible()
})

test('(e) link mode by keyboard only; Esc leaves it; an already linked concept says so', async ({ page }) => {
  await fileButton(page, NOTE.name).click()
  const trigger = page.getByRole('button', { name: 'Link to another concept' })
  await trigger.focus()
  await page.keyboard.press('Enter')

  // D26: focus moves to the mode banner heading, and ONE Tab reaches the first target
  const heading = page.getByRole('heading', { name: 'Choose a concept' })
  await expect(heading).toBeFocused()
  await page.keyboard.press('Tab')
  const first = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '')
  expect(first).toMatch(/^Link file to |, already linked$/)

  // Tab through the targets (reading order) to Greedy, then Enter, then Enter again on the dialog
  for (let i = 0; i < 80; i++) {
    const label = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '')
    if (label === 'Link file to Greedy') break
    await page.keyboard.press('Tab')
  }
  expect(await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))).toBe(
    'Link file to Greedy',
  )
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Link to Greedy' })
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('radio', { name: 'related to' })).toBeChecked()
  await dialog.getByRole('button', { name: 'Create connection' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Linked to Greedy · one file, 3 concepts')).toBeVisible()
  // D26: focus returns to the trigger
  await expect(trigger).toBeFocused()

  // Esc leaves link mode
  await trigger.click()
  await expect(heading).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(heading).toBeHidden()
})
