// e2e/motion.spec.ts — plan 60 §3 acceptance for motion: with "prefers-reduced-motion: reduce", selecting BFS, linking
// and undoing play no transform animation and nothing longer than 120 ms, and every result still appears; with motion
// allowed, the link-made sequence (thread → ring → panel switch) is over within 1.3 s.
import type { Page } from '@playwright/test'
import { NOTE } from './support/data'
import { fileButton, gotoApp } from './support/app'
import { expect, test } from './support/fixtures'

interface Seen {
  kind: string
  name: string
  duration: number
  /** Infinity for loops (spinners, skeleton shimmer). */
  finite: boolean
  props: string[]
}

/** Records every Animation the page starts (CSS animations and transitions, Motion's WAAPI, our own WAAPI pulses). */
async function recordAnimations(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const seen = new Map<Animation, Seen>()
    ;(window as unknown as { __anims: Map<Animation, Seen> }).__anims = seen
    const tick = () => {
      for (const a of document.getAnimations()) {
        if (seen.has(a)) continue
        const effect = a.effect as KeyframeEffect | null
        const props = new Set<string>()
        for (const frame of effect?.getKeyframes() ?? [])
          for (const key of Object.keys(frame))
            if (!['offset', 'computedOffset', 'easing', 'composite'].includes(key)) props.add(key)
        const timing = effect?.getTiming()
        seen.set(a, {
          kind: a.constructor.name,
          name: (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? '',
          duration: typeof timing?.duration === 'number' ? timing.duration : 0,
          finite: timing?.iterations !== Infinity,
          props: [...props],
        })
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}
const animations = (page: Page) =>
  page.evaluate(() => [...(window as unknown as { __anims: Map<Animation, Seen> }).__anims.values()])
const MOVES = /^(transform|translate|scale|rotate|x|y)$/

/** Select BFS, link the note to Dijkstra through link mode, then undo it (Jimmy's flow on the sample workspace). */
async function selectLinkUndo(page: Page): Promise<void> {
  await gotoApp(page, '/map/m_algorithms')
  await page.getByRole('button', { name: 'Focus BFS' }).click()
  await expect(page.locator('[data-concept-id="c_bfs"]')).toHaveAttribute('data-selected', 'true')
  await fileButton(page, NOTE.name).click()
  await page.getByRole('button', { name: 'Link to another concept' }).click()
  await page.getByRole('button', { name: 'Link file to Dijkstra' }).click()
  const dialog = page.getByRole('dialog', { name: 'Link to Dijkstra' })
  await dialog.getByRole('button', { name: 'Create connection' }).click()
  await expect(page.getByText('Linked to Dijkstra · one file, 3 concepts')).toBeVisible()
  await expect(page).toHaveURL(/concept=c_dijkstra/)
  await expect(page.locator('[data-testid="concept-panel"] [data-new]')).toHaveCount(1)
  await page.locator('body').click({ position: { x: 5, y: 400 } })
  await page.keyboard.press('ControlOrMeta+z')
  await expect(page.locator('[data-testid="concept-panel"]')).not.toContainText(NOTE.name)
}

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('select, link and undo: no movement, nothing over 120 ms, every result shown', async ({ page }) => {
    await recordAnimations(page)
    await selectLinkUndo(page)
    const seen = await animations(page)
    expect(
      seen.filter((a) => a.duration > 1 && a.props.some((p) => MOVES.test(p))),
      'transform animations under reduced motion',
    ).toEqual([])
    expect(
      seen.filter((a) => a.duration > 120),
      'animations longer than 120 ms under reduced motion',
    ).toEqual([])
    await expect(page.locator('[data-link-thread]')).toHaveCount(0)
  })
})

test('motion allowed: the link-made sequence is over within 1.3 s', async ({ page }) => {
  await recordAnimations(page)
  await gotoApp(page, '/map/m_algorithms?concept=c_bfs')
  await fileButton(page, NOTE.name).click()
  await page.getByRole('button', { name: 'Link to another concept' }).click()
  await page.getByRole('button', { name: 'Link file to Dijkstra' }).click()
  const dialog = page.getByRole('dialog', { name: 'Link to Dijkstra' })
  await dialog.getByRole('button', { name: 'Create connection' }).click()
  const start = Date.now()
  await expect(page.locator('[data-link-thread]')).toHaveCount(1) // the thread draws
  await expect(page).toHaveURL(/concept=c_dijkstra/, { timeout: 1_300 }) // the panel switches to the target
  await expect(page.locator('[data-link-thread]')).toHaveCount(0, { timeout: 1_300 - (Date.now() - start) })
  const seen = await animations(page)
  // the ring grows out of the target node (WAAPI, transform + opacity) and nothing in the sequence bounces past 1.2 s
  expect(seen.some((a) => a.kind === 'Animation' && a.duration === 520)).toBe(true)
  expect(seen.filter((a) => a.finite && a.duration > 1_200)).toEqual([])
})
