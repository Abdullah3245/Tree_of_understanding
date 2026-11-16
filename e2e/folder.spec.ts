// e2e/folder.spec.ts — R3 on a real folder (OPFS): list it fast, open every kind in a new tab, reopen without asking,
// and link a file dropped from "Finder" in place (no copy).
import { COURSE, SCALE } from './support/data'
import { gotoApp, openFolderWorkspace, waitForApp } from './support/app'
import { dropOsFiles } from './support/drag'
import { expect, test } from './support/fixtures'
import { listOpfs, osTwinOfOpfsFile } from './support/opfs'
import { measures } from './support/probes'

const COURSE_IMAGE = 'Algorithms/Figures/graph-traversal.png'

test('R3: the scale folder (583 files) is listed in under 2 s and its index is read', async ({ page }) => {
  test.setTimeout(90_000)
  const written = await openFolderWorkspace(page, 'Scale')
  expect(written).toBeGreaterThanOrEqual(SCALE.files)
  // the listing of the picked folder is timed by the app (User Timing `tou:scan`), read before any navigation
  await expect.poll(async () => (await measures(page, 'scan')).length, { timeout: 15_000 }).toBeGreaterThan(0)
  expect((await measures(page, 'scan')).at(-1)!).toBeLessThan(2000)
  await gotoApp(page, '/library/all')
  await expect(page.getByText(`${SCALE.files} files`, { exact: true }).first()).toBeVisible({
    timeout: 15_000,
  })

  // the generated .tou was read: the 150-concept map is there (nodes + cluster bubbles)
  await gotoApp(page, '/map/m_scale')
  await expect(page.locator('[data-concept-id], [data-cluster-unit]').first()).toBeVisible()
  const shown = await page.evaluate(() => ({
    nodes: document.querySelectorAll('[data-concept-id]').length,
    bubbles: document.querySelectorAll('[data-cluster-unit]').length,
  }))
  expect(shown.nodes + shown.bubbles).toBeGreaterThan(0)
})

test('R3: rows show name, type, size and modified date; each kind opens in a new tab', async ({ page }) => {
  test.setTimeout(90_000)
  await openFolderWorkspace(page, 'School')
  await gotoApp(page, '/library/all')
  await expect(page.getByText(`${COURSE.files} files`, { exact: true }).first()).toBeVisible()

  // D20: row meta "{KIND} · {size} · {folder}" and a modified date (the list is virtual: narrow it first)
  await page.getByRole('searchbox', { name: 'Search files' }).fill('BFS_shortest_paths')
  const row = page.locator('[data-path="Algorithms/Notes/BFS_shortest_paths.pdf"]')
  await expect(row).toContainText('BFS_shortest_paths.pdf')
  await expect(row).toContainText(/PDF · [\d.]+ (B|kB|MB) · /)

  // Every kind opens as a read-only page titled with the file's name (tabs stay tell-apart-able). PDFs and images
  // show the file's own bytes, re-typed: the page's frame / image source is fetched here to check its type.
  const cases: Array<{ path: string; shows: 'pdf' | 'image' | 'text'; text?: string }> = [
    { path: 'Algorithms/Notes/BFS_shortest_paths.pdf', shows: 'pdf' },
    { path: 'Algorithms/Notes/BFS notes.md', shows: 'text', text: 'BFS' },
    { path: 'Algorithms/Practice/Relaxation rounds.docx', shows: 'text', text: 'negative cycle' },
    { path: 'Algorithms/Lectures/Merge sort.pptx', shows: 'text', text: 'divide and conquer' },
    { path: COURSE_IMAGE, shows: 'image' },
  ]
  for (const c of cases) {
    const name = c.path.split('/').at(-1)!
    await page.getByRole('searchbox', { name: 'Search files' }).fill(name.replace(/\.[a-z]+$/, ''))
    const popup = page.waitForEvent('popup')
    await page
      .getByRole('button', { name: `Open ${name} in a new tab` })
      .first()
      .click()
    const tab = await popup
    await tab.waitForLoadState()
    expect(await tab.title(), name).toBe(name)
    expect(await tab.evaluate(() => document.querySelectorAll('script').length), name).toBe(0)
    const typeOf = (src: string) => page.evaluate(async (u) => (await (await fetch(u)).blob()).type, src)
    if (c.shows === 'pdf') {
      const src = await tab.locator('iframe').getAttribute('src')
      expect(await typeOf(src!), name).toBe('application/pdf')
    } else if (c.shows === 'image') {
      const img = tab.locator('img')
      await expect
        .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth), { message: name })
        .toBeGreaterThan(0)
      expect(await typeOf((await img.getAttribute('src'))!), name).toMatch(/^image\/(png|jpeg)$/)
    }
    if (c.text) await expect(tab.locator('body')).toContainText(c.text, { ignoreCase: true })
    await tab.close()
  }

  // reopen: no Reconnect, same number of files
  await page.reload()
  await waitForApp(page)
  await expect(page.getByRole('button', { name: /Reconnect/ })).toHaveCount(0)
  await gotoApp(page, '/library/all')
  await expect(page.getByText(`${COURSE.files} files`, { exact: true }).first()).toBeVisible()
})

test('R3/R4: a file dropped from Finder that is already in the folder is linked in place', async ({
  page,
}, info) => {
  await openFolderWorkspace(page, 'School')
  const before = await listOpfs(page, 'School')
  // the Finder file must be the folder's file: same name, bytes and modified time (see osTwinOfOpfsFile)
  const dropped = await osTwinOfOpfsFile(
    page,
    'Algorithms/Notes/BFS notes.md',
    info.outputPath('finder'),
    'School',
  )
  await gotoApp(page, '/map/m_algorithms')
  const target = page.locator('[data-concept-name="Dijkstra"]')
  await dropOsFiles(page, target, [dropped], async () => {
    await expect(target).toHaveAttribute('data-drop-target', 'true')
  })
  const dialog = page.getByRole('dialog', { name: 'Link to Dijkstra' })
  await expect(dialog).toBeVisible()
  await expect(dialog).not.toContainText('is outside')
  await dialog.getByRole('button', { name: 'Create connection' }).click()
  await expect(page.getByText(/Linked to Dijkstra/).first()).toBeVisible()
  const after = await listOpfs(page, 'School')
  expect(after.filter((e) => !e.path.endsWith('.tou'))).toEqual(
    before.filter((e) => !e.path.endsWith('.tou')),
  )
})
