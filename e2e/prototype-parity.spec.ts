// e2e/prototype-parity.spec.ts — the prototype's features survive (plan 10 §12), on the sample workspace, located by
// role and accessible name. PLAN D24: check 7 uses the topbar Undo; a separate test proves the toast's Undo works
// within 6 s.
import type { Page } from '@playwright/test'
import { COURSE, NOTE } from './support/data'
import { expandAllFolders, fileButton, firstEdgePill, gotoApp } from './support/app'
import { expect, test } from './support/fixtures'

const RELATIONS = [
  'related to',
  'example of',
  'requires',
  'part of',
  'similar to',
  'used for',
  'Custom label',
]
/** A link or a button with exactly this accessible name. */
const control = (page: Page, name: string) =>
  page
    .getByRole('link', { name, exact: true })
    .or(page.getByRole('button', { name, exact: true }))
    .first()
const dimmed = (page: Page, name: string) => page.locator(`[data-concept-name="${name}"]`)

async function linkNoteToDijkstra(page: Page): Promise<void> {
  await gotoApp(page, '/map/m_algorithms?concept=c_bfs')
  await fileButton(page, NOTE.name).click()
  await page.getByRole('button', { name: 'Link to another concept' }).click()
  await page.getByRole('button', { name: 'Link file to Dijkstra' }).click()
  const dialog = page.getByRole('dialog', { name: 'Link to Dijkstra' })
  for (const name of RELATIONS) await expect(dialog.getByRole('radio', { name })).toBeVisible()
  await expect(dialog.getByRole('radio', { name: 'related to' })).toBeChecked()
  await dialog.getByRole('button', { name: 'Create connection' }).click()
}

test('1 · Home: tagline, the three maps, the inbox and recent files', async ({ page }) => {
  await gotoApp(page, '/')
  await expect(page.getByRole('heading', { name: 'Make room for understanding.' })).toBeVisible()
  for (const map of ['Algorithms', 'Biology', 'HCI'])
    await expect(control(page, `Open ${map} map`)).toBeVisible()
  await expect(page.getByText('Waiting for a connection').first()).toBeVisible()
  await expect(page.getByText('Recently opened').first()).toBeVisible()
})

test('2 · Algorithms: one file count in the sidebar, the canvas caption and the Folders toolbar', async ({
  page,
}) => {
  const files = COURSE.maps.m_algorithms.files
  await gotoApp(page, '/')
  await control(page, 'Open Algorithms map').click()
  await expect(page.getByRole('heading', { name: 'Algorithms', exact: true }).first()).toBeVisible()
  await expect(page.getByText('Start with a concept').first()).toBeVisible()
  await expect(
    page
      .getByRole('navigation')
      .getByRole('link', { name: /Algorithms/ })
      .first(),
  ).toContainText(String(files))
  await expect(page.getByText(new RegExp(`· ${files} files`)).first()).toBeVisible()
  await gotoApp(page, '/map/m_algorithms?view=folders')
  await expect(page.getByText(new RegExp(`^${files} files in this map`)).first()).toBeVisible()
})

test('3 · Focus BFS: neighbours stay, the rest fades; focus mode off fades nothing', async ({ page }) => {
  await gotoApp(page, '/map/m_algorithms')
  await page.getByRole('button', { name: 'Focus BFS' }).click()
  await expect(page.getByRole('heading', { name: 'BFS', exact: true }).first()).toBeVisible()
  await expect(page.getByText(NOTE.name, { exact: true }).first()).toBeVisible()
  await page.getByRole('radio', { name: '1 hop' }).click()
  for (const name of ['Graph Theory', 'Shortest Paths'])
    await expect(dimmed(page, name)).toHaveAttribute('data-dimmed', 'false')
  for (const name of ['DFS', 'Sorting'])
    await expect(dimmed(page, name)).toHaveAttribute('data-dimmed', 'true')
  await page.getByRole('button', { name: 'Toggle focus mode' }).click()
  await expect(page.locator('[data-concept-id][data-dimmed="true"]')).toHaveCount(0)
})

test('4 · link mode starts from the file and Esc leaves it', async ({ page }) => {
  await gotoApp(page, '/map/m_algorithms?concept=c_bfs')
  await fileButton(page, NOTE.name).click()
  await page.getByRole('button', { name: 'Link to another concept' }).click()
  const banner = page.getByRole('heading', { name: 'Choose a concept' })
  await expect(banner).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(banner).toBeHidden()
})

test('5–7 · link to Dijkstra, see it three times in Folders, undo it from the topbar', async ({ page }) => {
  // 5
  await linkNoteToDijkstra(page)
  const toast = page.getByRole('status').filter({ hasText: 'Linked to Dijkstra · one file, 3 concepts' })
  await expect(toast).toBeVisible()
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible()
  await gotoApp(page, '/map/m_algorithms?concept=c_dijkstra')
  await expect(page.getByText(NOTE.name, { exact: true }).first()).toBeVisible()

  // 6 the note sits under BFS, Shortest Paths and Dijkstra and reads "3 concepts"
  await gotoApp(page, '/map/m_algorithms?view=folders')
  await expandAllFolders(page)
  const scroller = page.getByTestId('folders-scroller')
  const box = (await scroller.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  // Folders scrolls the just-linked row (under Dijkstra) into view; start the downward search from the top.
  await scroller.evaluate((el) => el.scrollTo({ top: 0 }))
  for (const id of ['c_bfs', 'c_shortest', 'c_dijkstra']) {
    const row = page.locator(`[data-row-kind="file"][data-concept-id="${id}"][data-path="${NOTE.path}"]`)
    for (let i = 0; i < 20 && !(await row.isVisible()); i++) await page.mouse.wheel(0, 400)
    await expect(row).toBeVisible()
    await expect(row).toContainText('3 concepts')
  }

  // 7 (D24) the topbar Undo reverses it
  await gotoApp(page, '/map/m_algorithms?concept=c_dijkstra')
  await page.getByRole('banner').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('Change undone. Your file is still safe.')).toBeVisible()
  await expect(page.getByText(NOTE.name, { exact: true })).toHaveCount(0)
  await gotoApp(page, '/map/m_algorithms?concept=c_bfs')
  await expect(page.getByText(NOTE.name, { exact: true }).first()).toBeVisible()
})

test('7b · the toast Undo works within 6 s (D24)', async ({ page }) => {
  await linkNoteToDijkstra(page)
  const toast = page.getByRole('status').filter({ hasText: 'Linked to Dijkstra' })
  await page.waitForTimeout(4_000)
  await toast.getByRole('button', { name: 'Undo' }).click({ timeout: 2_000 })
  await expect(page.getByText('Change undone. Your file is still safe.')).toBeVisible()
})

test('8 · ⌘K finds the concept and the file; Enter lands on All files', async ({ page }) => {
  await gotoApp(page, '/')
  await page.keyboard.press('ControlOrMeta+k')
  const field = page.getByRole('combobox', { name: 'Search concepts and files' })
  await expect(field).toBeFocused()
  await field.fill('bfs')
  await expect(page.getByRole('option', { name: /BFS/ }).first()).toBeVisible()
  await expect(page.getByRole('option').filter({ hasText: NOTE.name }).first()).toBeVisible()
  await page
    .getByRole('option')
    .filter({ hasText: /all files|Search files for/i })
    .first()
    .click()
  await expect(page).toHaveURL(/#\/library\/all/)
  await expect(page.locator('[data-path]').first()).toBeVisible()
})

test('9 · Library: three views, an empty search, and the way back', async ({ page }) => {
  for (const [scope, name] of [
    ['all', 'All files'],
    ['recent', 'Recent'],
    ['unlinked', 'Unlinked files'],
  ] as const) {
    await gotoApp(page, `/library/${scope}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.locator('nav [aria-current="page"]').first()).toHaveText(new RegExp(`^${name}\\d*$`))
  }
  await gotoApp(page, '/library/all')
  // free text falls back to close matches, so the empty state is reached with filters nothing can satisfy
  await page.getByRole('searchbox', { name: 'Search files' }).fill('concept:Dijkstra map:Biology')
  await expect(page.getByText(/^No files (found|match these filters)\.$/).first()).toBeVisible()
  await page.getByRole('button', { name: 'Clear search & filters' }).click()
  await expect(page.locator('[data-path]').first()).toBeVisible()
})

test('10 · a new map starts empty and takes its first concept', async ({ page }) => {
  await gotoApp(page, '/')
  await page
    .getByRole('button', { name: /New map/ })
    .first()
    .click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').first().fill('Statistics')
  await dialog.getByRole('button', { name: 'Create map' }).click()
  await expect(page.getByText('Start with one idea.').first()).toBeVisible()
  await page.getByRole('button', { name: 'Add a concept' }).first().click()
  await page.keyboard.type('Probability')
  await page.keyboard.press('Enter')
  const node = page.locator('[data-concept-name="Probability"]')
  await expect(node).toBeVisible()
  await page.getByRole('button', { name: 'Focus Probability' }).click()
  await expect(page.getByText('A place for your ideas').first()).toBeVisible()
})

test('11 · edit a relationship, then remove it and see Undo', async ({ page }) => {
  await gotoApp(page, '/map/m_algorithms')
  await firstEdgePill(page).click()
  const editor = page.getByRole('dialog', { name: 'Edit relationship' })
  await expect(editor).toBeVisible()
  await editor.getByText('used for', { exact: true }).click() // the radio is visually hidden behind its label
  await expect(editor.getByRole('radio', { name: 'used for' })).toBeChecked()
  await editor.getByRole('button', { name: 'Save relationship' }).click()
  await expect(page.getByText('Relationship updated.')).toBeVisible()
  await firstEdgePill(page).click()
  await page
    .getByRole('dialog', { name: 'Edit relationship' })
    .getByRole('button', { name: 'Remove connection' })
    .click()
  const toast = page.getByRole('status').filter({ hasText: 'Connection removed.' })
  await expect(toast).toBeVisible()
  await expect(toast.getByRole('button', { name: 'Undo' })).toBeVisible()
})

test('12 · help, profile and reset keep their words', async ({ page }) => {
  await gotoApp(page, '/')
  await page
    .getByRole('button', { name: /^Open guide$|^Help/ })
    .first()
    .click()
  await expect(page.getByText('A small guide to big ideas.')).toBeVisible()
  await page.keyboard.press('Escape')
  await gotoApp(page, '/settings/profile')
  await expect(page.getByRole('heading', { name: 'Your workspace' })).toBeVisible()
  await gotoApp(page, '/settings/data')
  await page
    .getByRole('button', { name: /Reset|Start fresh/ })
    .first()
    .click()
  await expect(page.getByText('Start fresh?')).toBeVisible()
})
