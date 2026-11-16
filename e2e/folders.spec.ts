// e2e/folders.spec.ts — R12: the Folders view is the map as a tree. Every concept is a folder, every link a row,
// one file can sit in several folders, and the counts agree everywhere (PLAN D18).
import { COURSE, NOTE } from './support/data'
import {
  collectTreeRows,
  expandAllFolders,
  fileButton,
  gotoApp,
  nodeFileCount,
  visibleFileRowNotIn,
} from './support/app'
import { dragOnto } from './support/drag'
import { expect, test } from './support/fixtures'
import { readIndex } from './support/idb'

const ALG = COURSE.maps.m_algorithms

test('Algorithms: 8 folders, 27 rows, 24 distinct files, and every count agrees', async ({ page }) => {
  await gotoApp(page, '/map/m_algorithms?view=folders')
  await expandAllFolders(page)
  // the tree is virtual: rows are collected by scrolling it from top to bottom
  const rows = await collectTreeRows(page)
  expect(rows.filter((r) => r.kind === 'folder')).toHaveLength(ALG.concepts)
  expect(rows.filter((r) => r.kind === 'file')).toHaveLength(ALG.links)
  expect(new Set(rows.filter((r) => r.kind === 'file').map((r) => r.path)).size).toBe(ALG.files)
  await expect(
    page.getByText(`${ALG.files} files in this map · in ${ALG.links} places`).first(),
  ).toBeVisible()

  // the sidebar row and the map caption say the same number of files
  await expect(
    page
      .getByRole('navigation')
      .getByRole('link', { name: /Algorithms/ })
      .first(),
  ).toContainText(String(ALG.files))
  await gotoApp(page, '/map/m_algorithms')
  await expect(
    page.getByText(new RegExp(`${ALG.concepts} concepts · ${ALG.files} files`)).first(),
  ).toBeVisible()

  // each folder holds as many rows as its node has files
  const index = (await readIndex(page, 'sample'))!
  const names = index.concepts.filter((c) => c.mapId === 'm_algorithms')
  const onMap = new Map<string, number>()
  for (const c of names) onMap.set(c.id, await nodeFileCount(page, c.name))
  await gotoApp(page, '/map/m_algorithms?view=folders')
  await expandAllFolders(page)
  const perFolder: Record<string, number> = {}
  for (const r of await collectTreeRows(page))
    if (r.kind === 'file') perFolder[r.conceptId] = (perFolder[r.conceptId] ?? 0) + 1
  for (const [id, n] of onMap) expect(perFolder[id] ?? 0, id).toBe(n)
})

test('a file linked to three concepts appears under all three folders', async ({ page }) => {
  await gotoApp(page, '/map/m_algorithms?concept=c_bfs')
  await fileButton(page, NOTE.name).click()
  await page.getByRole('button', { name: 'Link to another concept' }).click()
  await page.getByRole('button', { name: 'Link file to Dijkstra' }).click()
  await page
    .getByRole('dialog', { name: 'Link to Dijkstra' })
    .getByRole('button', { name: 'Create connection' })
    .click()
  await expect(page.getByText('Linked to Dijkstra · one file, 3 concepts')).toBeVisible()

  await gotoApp(page, '/map/m_algorithms?view=folders')
  await expandAllFolders(page)
  const noteRows = (await collectTreeRows(page)).filter((r) => r.kind === 'file' && r.path === NOTE.path)
  expect(noteRows.map((r) => r.conceptId).sort()).toEqual(['c_bfs', 'c_dijkstra', 'c_shortest'].sort())
  await expect(
    page.getByText(`${ALG.files} files in this map · in ${ALG.links + 1} places`).first(),
  ).toBeVisible()
})

test('dropping a file on the Greedy folder updates the Greedy node on the map without a reload', async ({
  page,
}) => {
  await gotoApp(page, '/map/m_algorithms?view=folders')
  await expandAllFolders(page)
  const greedy = page.locator('[data-row-kind="folder"][data-concept-id="c_greedy"]')
  // drag a file that is on screen next to the Greedy folder and not linked to Greedy yet (the tree is virtual)
  const source = await visibleFileRowNotIn(page, 'c_greedy')
  await dragOnto(page, source, greedy, async () => {
    await expect(greedy).toHaveAttribute('data-drop-target', 'true')
  })
  await page
    .getByRole('dialog', { name: 'Link to Greedy' })
    .getByRole('button', { name: 'Create connection' })
    .click()
  await expect(page.getByText(/^Linked to Greedy/).first()).toBeVisible()
  await page
    .getByRole('tab', { name: 'Map' })
    .or(page.getByRole('link', { name: 'Map', exact: true }))
    .first()
    .click()
  await expect(page.locator('[data-concept-name="Greedy"]')).toContainText(`${COURSE.greedyFiles + 1} files`)
})
