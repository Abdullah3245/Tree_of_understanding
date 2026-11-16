// e2e/search.spec.ts — R9 (find by what files say, tokens and filters) and R10 (suggest a concept from a file's text,
// on this computer). PLAN D22: the phrase queries run on the scale workspace (583 files, ≥ 300 indexed); tokens,
// filters (D15 labels) and suggestions on the sample workspace.
import type { Page } from '@playwright/test'
import { COURSE, SCALE, SEARCH_CASES, SUGGESTION_CASES, TOKEN_CASES } from './support/data'
import { gotoApp, loadScale } from './support/app'
import { expect, test } from './support/fixtures'
import { countIndexedTexts, idbGet, readIndex } from './support/idb'
import { measures } from './support/probes'

const searchBox = (page: Page) => page.getByRole('searchbox', { name: 'Search files' })
const countText = (page: Page, n: number) =>
  page.getByText(n === 1 ? '1 file' : `${n} files`, { exact: true }).first()

/** The search field reports its index (plan 80 §4.3 `data-index-state`); until it does, wait for the Lab's view. */
async function indexReady(page: Page): Promise<void> {
  const field = page.locator('[data-index-state]').first()
  if (await field.isVisible({ timeout: 2_000 }).catch(() => false)) {
    await expect(field).toHaveAttribute('data-index-state', 'ready', { timeout: 30_000 })
    return
  }
  test.info().annotations.push({ type: 'contract', description: 'no [data-index-state] on the search field' })
  await page.waitForTimeout(3_000)
}
const p95 = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.max(0, Math.ceil(xs.length * 0.95) - 1)] ?? 0

test('R9: ten phrases from inside files find the right file in the top 3 (583 files)', async ({ page }) => {
  test.setTimeout(90_000)
  await loadScale(page)
  await gotoApp(page, '/library/all')
  await expect(countText(page, SCALE.files)).toBeVisible()
  await indexReady(page)
  // D22: the claim is made at 300+ documents, so at least 300 files must really have their text in the index
  await expect
    .poll(() => countIndexedTexts(page, 'scale'), { timeout: 60_000, message: 'files with extracted text' })
    .toBeGreaterThanOrEqual(300)

  const misses: string[] = []
  for (const c of SEARCH_CASES) {
    await searchBox(page).fill(c.query)
    await expect(page.locator('[data-path]').first()).toBeVisible()
    await page.waitForTimeout(150) // let the debounced results settle
    const top = await page
      .locator('[data-path]')
      .evaluateAll((rows) => rows.slice(0, 3).map((r) => r.getAttribute('data-path')))
    if (!top.includes(c.path)) misses.push(`${c.query} → ${top.join(' | ')}`)
  }
  expect(misses.length, misses.join('\n')).toBeLessThanOrEqual(1) // at least 9 of 10
  const samples = await measures(page, 'search:query')
  expect(samples.length).toBeGreaterThanOrEqual(SEARCH_CASES.length)
  expect(p95(samples), 'p95 of tou:search:query').toBeLessThan(100)
})

test('R9: tokens list exactly the expected files', async ({ page }) => {
  await gotoApp(page, '/library/all')
  await indexReady(page)
  for (const c of TOKEN_CASES) {
    await searchBox(page).fill(c.query)
    await expect(countText(page, c.count), c.query).toBeVisible()
  }
})

test('R9: each filter (D15) narrows the list to the right number', async ({ page }) => {
  await gotoApp(page, '/library/all')
  await indexReady(page)
  await expect(countText(page, COURSE.files)).toBeVisible()

  const popover = page.getByRole('dialog', { name: 'Search filters' })
  const open = async () => {
    await page.getByRole('main').getByRole('button', { name: 'Open search filters' }).click()
    await expect(popover).toBeVisible()
    // the popover moves focus inside itself once it has mounted; focusing a field before that loses the race
    await expect.poll(() => popover.evaluate((el) => el.contains(document.activeElement))).toBe(true)
    return popover
  }
  // "File type" is a group of chips; the other filters are labelled selects (D15 labels)
  const choose = async (group: string, option: string) => {
    await open()
    const select = popover.getByRole('combobox', { name: group })
    if (await select.count()) {
      // by keyboard: the lower selects can sit below the fold of a tall popover at 800 px
      await select.focus()
      await page.keyboard.press('Enter')
      const item = page.getByRole('option', { name: new RegExp(`^${option}`) }).first()
      await expect(item).toBeAttached()
      await item.focus() // long lists scroll inside the select; focus + Enter needs no pointer
      await page.keyboard.press('Enter')
      // Escape while the list is still open would close the list, not the popover: wait for the list to go
      await expect(page.getByRole('listbox')).toHaveCount(0)
      await expect(select).toContainText(option)
    } else {
      await popover.getByRole('group', { name: group }).getByText(option, { exact: true }).first().click()
    }
    await page.keyboard.press('Escape')
    await expect(popover).toBeHidden()
  }
  const clear = async () => {
    await searchBox(page).fill('')
    await expect(countText(page, COURSE.files)).toBeVisible()
  }

  await choose('File type', 'PDF')
  await expect(countText(page, COURSE.kinds.pdf)).toBeVisible()
  await clear()
  await choose('Map', 'Biology')
  await expect(countText(page, COURSE.maps.m_biology.files)).toBeVisible()
  await clear()
  await choose('Concept', 'BFS')
  await expect(countText(page, COURSE.bfsFiles.length)).toBeVisible()
  await clear()
  await choose('Connections', 'Not yet linked')
  await expect(countText(page, COURSE.unlinked)).toBeVisible()
  await clear()
  await choose('Relationship', 'requires')
  await expect(countText(page, 1)).toBeVisible()
  await clear()

  // Modified "Past 7 days": the oracle is computed from the stored listing (rolling 7 days or from the start of
  // the day 7 days ago, both accepted)
  const files = (await idbGet<{ files: Array<{ modified: number }> }>(page, 'scans', 'sample'))?.files ?? []
  const now = Date.now()
  const day = new Date(now)
  day.setHours(0, 0, 0, 0)
  const oracles = new Set([
    files.filter((f) => f.modified >= now - 7 * 86_400_000).length,
    files.filter((f) => f.modified >= day.getTime() - 6 * 86_400_000).length,
    files.filter((f) => f.modified >= day.getTime() - 7 * 86_400_000).length,
  ])
  await choose('Modified', 'Past 7 days')
  const shownCount = async () =>
    Number(
      /\d+/.exec(
        (await page
          .getByRole('main')
          .getByText(/^\d+ files?$/)
          .first()
          .textContent()) ?? '',
      )?.[0],
    )
  await expect.poll(shownCount).not.toBe(COURSE.files)
  expect([...oracles]).toContain(await shownCount())
})

test('R10: the Unlinked inbox suggests the right concept for at least 8 of 10 files, offline', async ({
  page,
  net,
}) => {
  await gotoApp(page, '/library/unlinked')
  await indexReady(page)
  const names = new Map((await readIndex(page, 'sample'))!.concepts.map((c) => [c.id, c.name]))
  const foreignBefore = net.requests.filter((r) => r.host !== 'localhost').length

  const misses: string[] = []
  for (const c of SUGGESTION_CASES) {
    const row = page.locator(`[data-path="${c.path}"]`)
    await expect(row, c.path).toBeVisible()
    const expected = names.get(c.conceptId)!
    try {
      await expect(row).toContainText(expected, { timeout: 5_000 })
    } catch {
      misses.push(`${c.path}: expected ${expected}, row says "${(await row.textContent())?.trim()}"`)
    }
  }
  expect(misses.length, misses.join('\n')).toBeLessThanOrEqual(2)
  const foreignAfter = net.requests.filter((r) => r.host !== 'localhost').length
  expect(foreignAfter, 'requests that left this computer while suggesting').toBe(foreignBefore)
  for (const ms of await measures(page, 'suggest:file')) expect(ms).toBeLessThan(1000)
})
