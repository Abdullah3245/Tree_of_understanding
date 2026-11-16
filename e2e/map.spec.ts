// e2e/map.spec.ts — R5 (a fifty-concept map: labelled arrows, zoom, pan, click vs drag, positions kept) and R6 (focus
// fades exactly the right concepts, within 100 ms). Plan 30 §14 tests 2 and 3 are folded in (PLAN D5); the frame-rate
// tests live in map.perf.spec.ts only. Selectors are the PLAN D7 contract.
import type { Locator, Page } from '@playwright/test'
import { COURSE, EDGE_LABELS, SCALE } from './support/data'
import { brightIds, gotoApp, loadScale, waitForApp } from './support/app'
import { expect, test } from './support/fixtures'
import { brightSet, type Depth } from './support/graph'
import { readIndex } from './support/idb'
import { clickToPaint, measures } from './support/probes'

const M_FIFTY = 'm_fifty'
const DEPTHS: Array<{ label: string; depth: Depth }> = [
  { label: '1 hop', depth: 1 },
  { label: '2 hops', depth: 2 },
  { label: 'Whole map', depth: 'all' },
]

const stage = (page: Page) => page.getByTestId('map-viewport')
const zoomK = async (page: Page) => Number(await stage(page).getAttribute('data-k'))
const nodeById = (page: Page, id: string) => page.locator(`[data-concept-id="${id}"]`)

async function centre(locator: Locator): Promise<{ x: number; y: number }> {
  const box = (await locator.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
async function storedXY(page: Page, id: string): Promise<{ x: number; y: number } | undefined> {
  const c = (await readIndex(page, 'scale'))?.concepts.find((k) => k.id === id)
  return c && { x: c.x, y: c.y }
}

test.describe('R5 · the fifty-concept map', () => {
  test.beforeEach(async ({ page }) => {
    await loadScale(page)
    await gotoApp(page, `/map/${M_FIFTY}`)
    await expect(page.locator('[data-concept-id]').first()).toBeVisible()
  })

  test('draws 50 concepts and 80 arrows, each with a relationship label', async ({ page }) => {
    await expect(page.locator('[data-concept-id]')).toHaveCount(SCALE.m_fifty.concepts)
    await expect(page.locator('[data-edge-id]')).toHaveCount(SCALE.m_fifty.edges)
    // D7: every edge has its own arrowhead path (no marker-end) and a pill
    await expect(page.locator('[data-edge-id] [data-edge-head]')).toHaveCount(SCALE.m_fifty.edges)
    await expect(page.locator('[data-edge-id] [marker-end]')).toHaveCount(0)
    const labels = await page.locator('[data-edge-id] [data-edge-label]').allTextContents()
    expect(labels).toHaveLength(SCALE.m_fifty.edges)
    for (const label of labels) expect(EDGE_LABELS).toContain(label.trim())
    expect(new Set(labels.map((l) => l.trim()))).toEqual(new Set(EDGE_LABELS))
  })

  test('zooms with Ctrl + wheel, pinch and the buttons; a plain wheel pans', async ({ page }) => {
    const box = (await stage(page).boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)

    // D11: a plain wheel (two-finger scroll) pans: the zoom stays, the nodes move
    const k0 = await zoomK(page)
    const before = await centre(page.locator('[data-concept-id]').first())
    await page.mouse.wheel(0, 200)
    await expect
      .poll(async () => (await centre(page.locator('[data-concept-id]').first())).y)
      .not.toBe(before.y)
    expect(await zoomK(page)).toBe(k0)

    // Ctrl + wheel = pinch: zooms
    await page.keyboard.down('Control')
    await page.mouse.wheel(0, -300)
    await page.keyboard.up('Control')
    await expect.poll(() => zoomK(page)).toBeGreaterThan(k0)

    for (const name of ['Zoom out', 'Zoom in', 'Fit whole map', 'Reset zoom']) {
      const k = await zoomK(page)
      await page.getByRole('button', { name }).click()
      if (name === 'Reset zoom') await expect.poll(() => zoomK(page)).toBe(1)
      else await expect.poll(() => zoomK(page), { message: name }).not.toBe(k)
    }
    // Fit never zooms past 1 (D8)
    await page.getByRole('button', { name: 'Fit whole map' }).click()
    await expect.poll(() => zoomK(page)).toBeLessThanOrEqual(1)
  })

  test('a 3 px drag selects, a 10 px drag moves; the move is saved and survives a reload', async ({
    page,
  }) => {
    const index = (await readIndex(page, 'scale'))!
    const [first, second] = index.concepts.filter((c) => c.mapId === M_FIFTY)
    await page.getByRole('button', { name: 'Reset zoom' }).click()
    await expect.poll(() => zoomK(page)).toBe(1)

    // 3 px: a click. Selected, not moved.
    const a = nodeById(page, first!.id)
    const at = await centre(a)
    await page.mouse.move(at.x, at.y)
    await page.mouse.down()
    await page.mouse.move(at.x + 3, at.y, { steps: 3 })
    await page.mouse.up()
    await expect(a).toHaveAttribute('data-selected', 'true')
    await expect(page).toHaveURL(new RegExp(`concept=${first!.id}`))
    expect(await storedXY(page, first!.id)).toEqual({ x: first!.x, y: first!.y })

    // 10 px: a move. Moved by round(10 / k) ± 1, the selection does not change.
    const b = nodeById(page, second!.id)
    const bt = await centre(b)
    const k = await zoomK(page)
    await page.mouse.move(bt.x, bt.y)
    await page.mouse.down()
    await page.mouse.move(bt.x + 10, bt.y, { steps: 3 })
    await page.mouse.up()
    await expect(b).toHaveAttribute('data-selected', 'false')
    await expect(a).toHaveAttribute('data-selected', 'true')
    await expect
      .poll(async () => (await storedXY(page, second!.id))?.x, { timeout: 5_000 })
      .not.toBe(second!.x)
    const moved = (await storedXY(page, second!.id))!
    expect(Math.abs(moved.x - second!.x - Math.round(10 / k))).toBeLessThanOrEqual(1)
    expect(Math.abs(moved.y - second!.y)).toBeLessThanOrEqual(1)
    const transform = await b.getAttribute('transform')

    await page.reload()
    await waitForApp(page)
    expect(await storedXY(page, second!.id)).toEqual(moved)
    await expect(nodeById(page, second!.id)).toHaveAttribute('transform', transform!)
  })
})

test.describe('R6 · focus', () => {
  test('BFS at 1 hop fades exactly DFS, Sorting, Greedy, Bellman–Ford and Dijkstra (plan 30 test 3)', async ({
    page,
  }) => {
    await gotoApp(page, '/map/m_algorithms')
    await page.getByRole('button', { name: 'Focus BFS' }).click()
    await page.getByRole('radio', { name: '1 hop' }).click()
    const dimmed = await page.evaluate(() =>
      [...document.querySelectorAll<SVGGElement>('[data-concept-id][data-dimmed="true"]')]
        .map((n) => n.dataset.conceptId!)
        .sort(),
    )
    expect(dimmed).toEqual(['c_bellman', 'c_dfs', 'c_dijkstra', 'c_greedy', 'c_sorting'])
    const bright = await brightIds(page)
    expect(bright).toHaveLength(COURSE.bfsBright[1].length)
    // "Whole map" = no hop limit: everything connected to BFS stays; only Sorting (an island) fades (plan 30 §14)
    await page.getByRole('radio', { name: 'Whole map' }).click()
    const index = (await readIndex(page, 'sample'))!
    await expect
      .poll(() => brightIds(page))
      .toEqual([...brightSet(index, 'm_algorithms', 'c_bfs', 'all')].sort())
    await expect(page.locator('[data-concept-id][data-dimmed="true"]')).toHaveCount(1)
    await expect(page.locator('[data-concept-id="c_sorting"]')).toHaveAttribute('data-dimmed', 'true')
    // focus mode off: nothing fades
    await page.getByRole('radio', { name: '1 hop' }).click()
    await page.getByRole('button', { name: 'Toggle focus mode' }).click()
    await expect(page.locator('[data-concept-id][data-dimmed="true"]')).toHaveCount(0)
  })

  test('every concept of the fifty map × 3 depths: the bright set is exact and paints in < 100 ms', async ({
    page,
  }) => {
    test.setTimeout(180_000)
    await loadScale(page)
    await gotoApp(page, `/map/${M_FIFTY}`)
    const index = (await readIndex(page, 'scale'))!
    const concepts = index.concepts.filter((c) => c.mapId === M_FIFTY)
    expect(concepts).toHaveLength(SCALE.m_fifty.concepts)
    await page.getByRole('button', { name: 'Fit whole map' }).click()
    // one unmeasured selection first: the very first interaction of a fresh page also pays for compiling the code
    await nodeById(page, concepts[0]!.id).click()

    const slow: string[] = []
    for (const { label, depth } of DEPTHS) {
      const radio = page.getByRole('radio', { name: label })
      if (!(await radio.isChecked())) {
        const ms = await clickToPaint(page, radio)
        if (ms > 100) slow.push(`depth ${label}: ${Math.round(ms)} ms`)
      }
      for (const concept of concepts) {
        const node = nodeById(page, concept.id)
        const ms = await clickToPaint(page, node)
        if (ms > 100) slow.push(`${concept.name} @ ${label}: ${Math.round(ms)} ms`)
        expect(await brightIds(page), `${concept.name} @ ${label}`).toEqual(
          [...brightSet(index, M_FIFTY, concept.id, depth)].sort(),
        )
      }
    }
    expect(slow, 'click → paint over 100 ms').toEqual([])
    const samples = await measures(page, 'focus:update')
    expect(samples.length).toBeGreaterThan(0)
    expect(
      samples.filter((ms) => ms >= 100),
      'tou:focus:update samples ≥ 100 ms',
    ).toEqual([])
  })
})
