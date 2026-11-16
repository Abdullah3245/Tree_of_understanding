// e2e/map.perf.spec.ts — R5 and R8 frame rates (project "perf": `npm run e2e:perf`, one worker, never in CI).
// PLAN D5: every fps test lives in this file and passes at fps > 50. PLAN D19: the map tests start at 100 % (press
// "1" with Concept 1 selected), at a level of detail that is not "far", with at least 20 relationship labels on screen.
import type { Page, TestInfo } from '@playwright/test'
import { SCALE } from './support/data'
import { gotoApp, loadScale } from './support/app'
import { expect, test } from './support/fixtures'
import { startFrameProbe, stopFrameProbe, type FrameStats } from './support/probes'

async function check(name: string, stats: FrameStats, info: TestInfo): Promise<void> {
  await info.attach('fps.json', {
    body: JSON.stringify({ [name]: stats }, null, 2),
    contentType: 'application/json',
  })
  expect(stats.frames, `${name}: frames counted`).toBeGreaterThan(30)
  expect(stats.fps, `${name}: fps`).toBeGreaterThan(50)
  expect(stats.slowFrames, `${name}: frames over 20 ms`).toBeLessThanOrEqual(Math.ceil(stats.frames * 0.05))
}

async function at100(page: Page, conceptName: string): Promise<{ x: number; y: number }> {
  const node = page.getByRole('button', { name: `Focus ${conceptName}`, exact: true })
  await node.click()
  await node.focus()
  await page.keyboard.press('1')
  await expect(page.getByTestId('map-viewport')).toHaveAttribute('data-k', '1.00')
  await expect(page.locator('svg[data-lod]')).not.toHaveAttribute('data-lod', 'far')
  const box = (await page.getByTestId('map-viewport').boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}

async function visibleLabels(page: Page): Promise<number> {
  return page.evaluate(() => {
    const vw = innerWidth
    const vh = innerHeight
    return [...document.querySelectorAll('[data-edge-label]')].filter((el) => {
      const r = el.getBoundingClientRect()
      return r.width > 0 && r.right > 0 && r.bottom > 0 && r.left < vw && r.top < vh
    }).length
  })
}

async function dragPan(page: Page, from: { x: number; y: number }, ms = 2000): Promise<void> {
  const steps = 120
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2
    await page.mouse.move(from.x + Math.cos(a) * 160 - 160, from.y + Math.sin(a) * 120)
    await page.waitForTimeout(ms / steps)
  }
  await page.mouse.up()
}

test.describe('R5 · the fifty-concept map at 100 %', () => {
  test.beforeEach(async ({ page }) => {
    await loadScale(page)
    await gotoApp(page, '/map/m_fifty?perf=1')
    await expect(page.locator('[data-concept-id]')).toHaveCount(SCALE.m_fifty.concepts)
  })

  test('wheel panning stays above 50 fps', async ({ page }, info) => {
    const centre = await at100(page, SCALE.m_fifty.firstConcept)
    expect(await visibleLabels(page)).toBeGreaterThanOrEqual(20)
    await page.mouse.move(centre.x, centre.y)
    await startFrameProbe(page)
    for (let i = 0; i < 60; i++) {
      await page.mouse.wheel(0, i % 20 < 10 ? 40 : -40)
      await page.waitForTimeout(16)
    }
    await check('fifty: wheel pan', await stopFrameProbe(page), info)
  })

  test('pinch / Ctrl + wheel zoom stays above 50 fps', async ({ page }, info) => {
    const centre = await at100(page, SCALE.m_fifty.firstConcept)
    await page.mouse.move(centre.x, centre.y)
    await startFrameProbe(page)
    await page.keyboard.down('Control')
    for (let i = 0; i < 30; i++) {
      await page.mouse.wheel(0, i < 15 ? -40 : 40)
      await page.waitForTimeout(16)
    }
    await page.keyboard.up('Control')
    await check('fifty: pinch zoom', await stopFrameProbe(page), info)
  })

  test('dragging the canvas stays above 50 fps', async ({ page }, info) => {
    const centre = await at100(page, SCALE.m_fifty.firstConcept)
    // start the drag on empty paper, away from any node
    const empty = await page.evaluate(({ x, y }) => {
      for (let dy = 0; dy < 300; dy += 20)
        for (const sx of [1, -1])
          for (let dx = 0; dx < 400; dx += 20) {
            const px = x + sx * dx
            const el = document.elementFromPoint(px, y + dy)
            if (el && !el.closest('[data-concept-id], [data-edge-id], button')) return { x: px, y: y + dy }
          }
      return { x, y }
    }, centre)
    await startFrameProbe(page)
    await dragPan(page, empty)
    await check('fifty: drag pan', await stopFrameProbe(page), info)
  })

  test('the zoom buttons stay above 50 fps', async ({ page }, info) => {
    await at100(page, SCALE.m_fifty.firstConcept)
    await page.getByRole('button', { name: 'Zoom out' }).click()
    await page.getByRole('button', { name: 'Zoom out' }).click()
    await startFrameProbe(page)
    for (let i = 0; i < 10; i++) {
      await page.getByRole('button', { name: i < 5 ? 'Zoom in' : 'Zoom out' }).click()
      await page.waitForTimeout(120)
    }
    await check('fifty: zoom buttons', await stopFrameProbe(page), info)
  })
})

test.describe('R8 · 583 files', () => {
  test.beforeEach(async ({ page }) => {
    await loadScale(page)
  })

  test('the scale map with 5 cluster bubbles pans above 50 fps', async ({ page }, info) => {
    await gotoApp(page, '/map/m_scale?perf=1')
    await page.getByRole('button', { name: `Focus ${SCALE.m_scale.firstConcept}`, exact: true }).click()
    await page.getByRole('button', { name: 'Cluster concepts' }).click()
    await expect(page.locator('[data-cluster-unit]')).toHaveCount(SCALE.m_scale.units - 1)
    const box = (await page.getByTestId('map-viewport').boundingBox())!
    await startFrameProbe(page)
    await dragPan(page, { x: box.x + 40, y: box.y + box.height - 60 })
    await check('scale: drag pan with bubbles', await stopFrameProbe(page), info)
  })

  for (const where of [
    { name: 'Folders tree', hash: '/map/m_scale?view=folders', scroller: '[data-testid="folders-scroller"]' },
    { name: 'Library', hash: '/library/all', scroller: '[data-testid^="library-scroll"]' },
  ])
    test(`scrolling the ${where.name} stays above 50 fps`, async ({ page }, info) => {
      await gotoApp(page, where.hash)
      const scroller = page.locator(where.scroller)
      await expect(scroller).toBeVisible()
      const box = (await scroller.boundingBox())!
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await startFrameProbe(page)
      for (let i = 0; i < 20; i++) {
        await page.mouse.wheel(0, 400)
        await page.waitForTimeout(50)
      }
      await check(`scale: ${where.name} scroll`, await stopFrameProbe(page), info)
    })
})
