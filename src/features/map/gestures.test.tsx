// src/features/map/gestures.test.tsx — click vs drag (R5, D10), the revert rule, background pan and drag-to-connect.
import { act, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAppStore } from '@/lib/store'
import { useMapUi } from '@/features/map/mapUiStore'
import {
  currentLocation,
  frames,
  hydrateCourse,
  installPointerEvent,
  pointer,
  renderMap,
  stubLayout,
} from '@/features/map/test-utils'

/** The world group's transform as numbers: client = t + map × k (the stage sits at 0,0). */
function camera() {
  const t = document.querySelector('.map-world')!.getAttribute('transform')!
  const m = /translate\(([-\d.]+) ([-\d.]+)\) scale\(([-\d.]+)\)/.exec(t)!
  return { x: Number(m[1]), y: Number(m[2]), k: Number(m[3]) }
}
const toClient = (x: number, y: number) => {
  const c = camera()
  return { x: c.x + x * c.k, y: c.y + y * c.k }
}
const nodeEl = (id: string) => document.querySelector<SVGGElement>(`[data-concept-id="${id}"]`)!
const bodyOf = (id: string) => nodeEl(id).querySelector('rect.node-body')!

beforeEach(async () => {
  installPointerEvent()
  stubLayout()
  await hydrateCourse()
})
afterEach(() => {
  act(() => useMapUi.getState().reset())
})

describe('click vs drag (D10)', () => {
  it('a 3 px wobble is a click: it selects and moves nothing', async () => {
    const move = vi.spyOn(useAppStore.getState(), 'moveConcept')
    renderMap()
    await frames(1)
    const at = toClient(190, 260)
    pointer(bodyOf('c_bfs'), 'pointerdown', at.x, at.y)
    pointer(bodyOf('c_bfs'), 'pointermove', at.x + 3, at.y)
    pointer(bodyOf('c_bfs'), 'pointerup', at.x + 3, at.y)
    await frames(1)
    expect(move).not.toHaveBeenCalled()
    expect(currentLocation()).toContain('concept=c_bfs')
    expect(nodeEl('c_bfs').getAttribute('data-selected')).toBe('true')
  })

  it('a 10 px drag commits exactly one rounded move and leaves the selection alone', async () => {
    const move = vi.spyOn(useAppStore.getState(), 'moveConcept')
    renderMap()
    await frames(1)
    const { k } = camera()
    const at = toClient(190, 260)
    pointer(bodyOf('c_bfs'), 'pointerdown', at.x, at.y)
    for (let dx = 2; dx <= 10; dx += 2) pointer(bodyOf('c_bfs'), 'pointermove', at.x + dx, at.y)
    await frames(1)
    // The node followed the pointer without a render…
    expect(nodeEl('c_bfs').getAttribute('transform')).not.toBe('translate(190 260)')
    expect(move).not.toHaveBeenCalled()
    pointer(bodyOf('c_bfs'), 'pointerup', at.x + 10, at.y)
    await frames(1)
    // …and the store heard once, at pointerup.
    expect(move).toHaveBeenCalledTimes(1)
    const [id, x, y] = move.mock.calls[0]!
    expect(id).toBe('c_bfs')
    expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true)
    expect(x).toBe(Math.round(190 + 10 / k))
    expect(y).toBe(260)
    expect(currentLocation()).not.toContain('concept=')
  })

  it('pointercancel puts the node and its edges back (the revert rule)', async () => {
    const move = vi.spyOn(useAppStore.getState(), 'moveConcept')
    renderMap()
    await frames(1)
    const line = document.querySelector('[data-edge-id="e_alg_3"] .map-edge-line')!
    const d0 = line.getAttribute('d')
    const at = toClient(190, 260)
    pointer(bodyOf('c_bfs'), 'pointerdown', at.x, at.y)
    pointer(bodyOf('c_bfs'), 'pointermove', at.x + 40, at.y + 30)
    await frames(1)
    expect(line.getAttribute('d')).not.toBe(d0)
    pointer(bodyOf('c_bfs'), 'pointercancel', at.x + 40, at.y + 30)
    expect(nodeEl('c_bfs').getAttribute('transform')).toBe('translate(190 260)')
    expect(line.getAttribute('d')).toBe(d0)
    expect(move).not.toHaveBeenCalled()
  })

  it('a press released off the stage before 4 px never turns into a drag later', async () => {
    const move = vi.spyOn(useAppStore.getState(), 'moveConcept')
    renderMap()
    await frames(1)
    const at = toClient(190, 260)
    pointer(bodyOf('c_bfs'), 'pointerdown', at.x, at.y)
    // The flick leaves the stage in one step; the release lands on the window, not on the stage.
    pointer(document.body, 'pointerup', 1100, 400)
    const stage = screen.getByTestId('map-viewport')
    pointer(stage, 'pointermove', at.x + 120, at.y + 200, { buttons: 0 })
    await frames(1)
    expect(nodeEl('c_bfs').getAttribute('transform')).toBe('translate(190 260)')
    expect(nodeEl('c_bfs').hasAttribute('data-dragging')).toBe(false)
    // The next click is a click again.
    const dj = toClient(540, 650)
    pointer(bodyOf('c_dijkstra'), 'pointerdown', dj.x, dj.y)
    pointer(bodyOf('c_dijkstra'), 'pointerup', dj.x, dj.y)
    await frames(1)
    expect(move).not.toHaveBeenCalled()
    expect(currentLocation()).toContain('concept=c_dijkstra')
  })

  it('a pointer move with no button down ends a press the stage never saw released', async () => {
    const move = vi.spyOn(useAppStore.getState(), 'moveConcept')
    renderMap()
    await frames(1)
    const at = toClient(190, 260)
    pointer(bodyOf('c_bfs'), 'pointerdown', at.x, at.y)
    pointer(bodyOf('c_bfs'), 'pointermove', at.x + 2, at.y)
    // No pointerup reached anyone (e.g. it was swallowed by another window); the button is now up.
    pointer(screen.getByTestId('map-viewport'), 'pointermove', at.x + 90, at.y + 90, { buttons: 0 })
    await frames(1)
    expect(nodeEl('c_bfs').getAttribute('transform')).toBe('translate(190 260)')
    expect(move).not.toHaveBeenCalled()
  })

  it('dragging the background pans the world group', async () => {
    renderMap()
    await frames(1)
    const before = camera()
    const stage = screen.getByTestId('map-viewport')
    pointer(stage, 'pointerdown', 20, 20)
    pointer(stage, 'pointermove', 60, 50)
    pointer(stage, 'pointermove', 120, 90)
    await frames(1)
    pointer(stage, 'pointerup', 120, 90)
    await frames(1)
    const after = camera()
    expect(after.x - before.x).toBeCloseTo(100, 0)
    expect(after.y - before.y).toBeCloseTo(70, 0)
    expect(after.k).toBe(before.k)
  })

  it('a double-click on empty canvas opens the name editor there', async () => {
    renderMap()
    await frames(1)
    const stage = screen.getByTestId('map-viewport')
    for (let i = 0; i < 2; i++) {
      pointer(stage, 'pointerdown', 30, 600)
      pointer(stage, 'pointerup', 30, 600)
    }
    await frames(1)
    expect(useMapUi.getState().editor).toMatchObject({ kind: 'create' })
    expect(screen.getByPlaceholderText('Name this concept')).toBeInTheDocument()
  })
})

describe('drag-to-connect (D10)', () => {
  it('dropping the connector on another concept proposes that edge', async () => {
    renderMap()
    await frames(1)
    const knob = nodeEl('c_bfs').querySelector('[data-connector]')!
    expect(knob).not.toBeNull()
    const from = toClient(190 + 70, 260)
    const to = toClient(540, 650) // Dijkstra
    pointer(knob, 'pointerdown', from.x, from.y)
    pointer(knob, 'pointermove', from.x + 20, from.y + 20)
    pointer(knob, 'pointermove', to.x, to.y)
    await frames(1)
    expect(nodeEl('c_dijkstra').hasAttribute('data-connect-target')).toBe(true)
    expect(document.querySelector('.map-rubber')!.getAttribute('d')).toMatch(/^M.+L.+$/)
    pointer(knob, 'pointerup', to.x, to.y)
    await frames(1)
    expect(useMapUi.getState().connectDraft).toMatchObject({ from: 'c_bfs', to: 'c_dijkstra' })
    expect(nodeEl('c_dijkstra').hasAttribute('data-connect-target')).toBe(false)
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('dropping the connector on empty canvas does nothing', async () => {
    const create = vi.spyOn(useAppStore.getState(), 'createEdge')
    renderMap()
    await frames(1)
    const knob = nodeEl('c_bfs').querySelector('[data-connector]')!
    const from = toClient(190 + 70, 260)
    pointer(knob, 'pointerdown', from.x, from.y)
    pointer(knob, 'pointermove', 860, 40)
    await frames(1)
    pointer(knob, 'pointerup', 860, 40)
    await frames(1)
    expect(useMapUi.getState().connectDraft).toBeNull()
    expect(useMapUi.getState().editor).toBeNull()
    expect(create).not.toHaveBeenCalled()
    expect(document.querySelector('.map-rubber')!.getAttribute('d')).toBe('')
  })
})
