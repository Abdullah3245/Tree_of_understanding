// e2e/scale.spec.ts — R8: 583 files, 150 concepts. Clusters tame the big map, long lists stay virtual, and the app
// reopens in under a second. (Frame rates: map.perf.spec.ts, PLAN D5.)
import type { Locator, Page } from '@playwright/test'
import { SCALE } from './support/data'
import { expandAllFolders, gotoApp, loadScale, waitForApp } from './support/app'
import { expect, test } from './support/fixtures'
import { measures } from './support/probes'

test.beforeEach(async ({ page }) => {
  await loadScale(page)
})

/** Scrolls a virtual list to its end with the mouse wheel; returns the largest number of rows ever in the DOM. */
async function scrollToEnd(page: Page, scroller: Locator, rows: string): Promise<number> {
  const box = (await scroller.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  let most = 0
  for (let i = 0; i < 200; i++) {
    most = Math.max(most, await scroller.locator(rows).count())
    const atEnd = await scroller.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2)
    if (atEnd) break
    await page.mouse.wheel(0, 1200)
    await page.waitForTimeout(16)
  }
  return Math.max(most, await scroller.locator(rows).count())
}

test('the scale map clusters into 5 bubbles + the 25 concepts of Unit 1 (plan 30 test 5)', async ({
  page,
}) => {
  await gotoApp(page, '/map/m_scale')
  await page.getByRole('button', { name: `Focus ${SCALE.m_scale.firstConcept}`, exact: true }).click()
  await page.getByRole('button', { name: 'Cluster concepts' }).click()
  await expect(page.locator('[data-cluster-unit]')).toHaveCount(SCALE.m_scale.units - 1)
  await expect(page.locator('[data-concept-id]')).toHaveCount(SCALE.m_scale.perUnit)
  // D19 legibility: the svg reports its level of detail
  await expect(page.locator('svg[data-lod]')).toHaveAttribute('data-lod', /near|mid|far/)
})

test('the Folders tree of m_scale keeps fewer than 120 rows in the DOM and reaches the last row', async ({
  page,
}) => {
  await gotoApp(page, '/map/m_scale?view=folders')
  await expandAllFolders(page)
  const scroller = page.getByTestId('folders-scroller')
  await expect(scroller.locator('[data-row-kind]').first()).toBeVisible()
  const most = await scrollToEnd(page, scroller, '[data-row-kind]')
  expect(most).toBeLessThan(120)
  // D18: "{files} files in this map · in {links} places"
  await expect(
    page.getByText(`${SCALE.m_scale.files} files in this map · in ${SCALE.m_scale.links} places`).first(),
  ).toBeVisible()
  await expect(scroller.locator('[data-row-kind]').last()).toBeInViewport()
})

test('the Library lists 583 files with fewer than 80 rows in the DOM and reaches the end', async ({
  page,
}) => {
  await gotoApp(page, '/library/all')
  await expect(page.getByText(`${SCALE.files} files`, { exact: true }).first()).toBeVisible()
  const scroller = page.locator('[data-testid^="library-scroll"]')
  const most = await scrollToEnd(page, scroller, '[data-path]')
  expect(most).toBeLessThan(80)
  await expect(scroller.locator('[data-path]').last()).toBeInViewport()
})

test('a reload paints the cached workspace in under 1 s', async ({ page }) => {
  test.skip(!!process.env.E2E_DEV, 'timed on the production build (the dev server serves unbundled modules)')
  await gotoApp(page, '/map/m_scale')
  await page.reload()
  await waitForApp(page)
  const reopen = await measures(page, 'reopen')
  expect(reopen.length).toBeGreaterThan(0)
  expect(reopen[0]!).toBeLessThan(1000)
})
