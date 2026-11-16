// src/features/map/MapCanvas.test.tsx — the Algorithms sample map in jsdom: the D7 DOM contract and its labels, focus
// (R6), keyboard access, link mode (D26), clusters (R8), the edge editor, and no React renders while the wheel zooms.
import { Profiler } from 'react'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readingOrder } from '@/lib/graph/geometry'
import { TOAST } from '@/lib/copy'
import { BFS_NOTE_PATH } from '@/lib/sample/datasets/course'
import { useAppStore } from '@/lib/store'
import { MapCanvas } from '@/features/map/MapCanvas'
import { getNodeClientRect, openEdgeEditor, useMapUi } from '@/features/map/mapUiStore'
import {
  currentLocation,
  frames,
  hydrateCourse,
  installPointerEvent,
  navigateMap,
  renderMap,
  stubLayout,
} from '@/features/map/test-utils'

const NAMES: Record<string, string> = {
  c_graph: 'Graph Theory',
  c_bfs: 'BFS',
  c_dfs: 'DFS',
  c_sorting: 'Sorting',
  c_shortest: 'Shortest Paths',
  c_greedy: 'Greedy',
  c_bellman: 'Bellman–Ford',
  c_dijkstra: 'Dijkstra',
}
const DEGREE: Record<string, number> = {
  c_graph: 2,
  c_bfs: 2,
  c_dfs: 1,
  c_sorting: 0,
  c_shortest: 3,
  c_greedy: 1,
  c_bellman: 1,
  c_dijkstra: 2,
}

const node = (container: HTMLElement, id: string) =>
  container.querySelector<SVGGElement>(`[data-concept-id="${id}"]`)!
const dimmed = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-concept-id][data-dimmed="true"]')]
    .map((n) => n.getAttribute('data-concept-id'))
    .sort()

beforeEach(async () => {
  installPointerEvent()
  stubLayout()
  await hydrateCourse()
})
afterEach(() => {
  act(() => useMapUi.getState().reset())
})

describe('D7 DOM contract on the Algorithms sample', () => {
  it('renders every node, edge, label and control the e2e suite reads', async () => {
    const { container } = renderMap()
    await frames(2)

    const nodes = [...container.querySelectorAll('[data-concept-id]')]
    expect(nodes.map((n) => n.getAttribute('data-concept-id')).sort()).toEqual(Object.keys(NAMES).sort())
    for (const n of nodes) {
      const id = n.getAttribute('data-concept-id')!
      expect(n.tagName.toLowerCase()).toBe('g')
      expect(n.getAttribute('data-concept-name')).toBe(NAMES[id])
      expect(n.getAttribute('data-dimmed')).toBe('false')
      expect(n.getAttribute('data-selected')).toBe('false')
      expect(n.getAttribute('data-drop-target')).toBe('false')
      expect(n.getAttribute('data-state')).toBe('default')
      expect(n.getAttribute('role')).toBe('button')
      expect(n.getAttribute('aria-label')).toBe(`Focus ${NAMES[id]}`)
      const desc = document.getElementById(n.getAttribute('aria-describedby')!)
      expect(desc?.textContent).toMatch(new RegExp(`^\\d+ files?, ${DEGREE[id]} connections?$`))
    }
    expect(node(container, 'c_graph')).toHaveAccessibleDescription('4 files, 2 connections')

    const edges = [...container.querySelectorAll('[data-edge-id]')]
    expect(edges.map((e) => e.getAttribute('data-edge-id')).sort()).toEqual([
      'e_alg_1',
      'e_alg_2',
      'e_alg_3',
      'e_alg_4',
      'e_alg_5',
      'e_alg_6',
    ])
    for (const e of edges) {
      const heads = e.querySelectorAll('path[data-edge-head]')
      expect(heads).toHaveLength(1)
      expect(heads[0]!.getAttribute('d')).toMatch(/^M[\d.\s-]+L.+Z$/)
    }
    expect(container.querySelectorAll('[data-edge-head]')).toHaveLength(6)
    expect(container.querySelector('[marker-end]')).toBeNull()
    expect(container.querySelector('marker')).toBeNull()
    expect(
      [...container.querySelectorAll('[data-edge-label]')]
        .map((p) => p.getAttribute('data-edge-label'))
        .sort(),
    ).toEqual(['example of', 'example of', 'example of', 'part of', 'part of', 'requires'])

    const stage = screen.getByTestId('map-viewport')
    expect(stage.getAttribute('data-k')).toMatch(/^\d+\.\d{2}$/)
    expect(container.querySelector('svg.map-svg')!.getAttribute('data-lod')).toMatch(/^(near|mid|far)$/)

    expect(screen.getByRole('button', { name: 'Cluster concepts' })).toHaveAttribute('aria-pressed', 'false')
    for (const name of ['Connect', 'Add concept', 'Share', 'Reset zoom', 'Toggle focus mode'])
      expect(screen.getByRole('button', { name })).toBeInTheDocument()
    const depth = screen.getByRole('radiogroup', { name: 'Focus depth' })
    expect(
      within(depth)
        .getAllByRole('radio')
        .map((r) => r.textContent),
    ).toEqual(['1 hop', '2 hops', 'Whole map'])
  })

  it('getNodeClientRect answers for a rendered concept and null for anything else', async () => {
    renderMap()
    await frames(1)
    expect(getNodeClientRect('c_bfs')).toMatchObject({
      width: expect.any(Number),
      height: expect.any(Number),
    })
    expect(getNodeClientRect('c_nope')).toBeNull()
  })
})

describe('focus (R6)', () => {
  it('Enter on BFS selects it through the URL and fades everything beyond one hop', async () => {
    const { container } = renderMap()
    await frames(1)
    const bfs = node(container, 'c_bfs')
    act(() => bfs.focus())
    fireEvent.keyDown(bfs, { key: 'Enter' })
    await frames(1)
    expect(currentLocation()).toContain('concept=c_bfs')
    expect(bfs.getAttribute('data-selected')).toBe('true')
    expect(dimmed(container)).toEqual(['c_bellman', 'c_dfs', 'c_dijkstra', 'c_greedy', 'c_sorting'])

    fireEvent.click(screen.getByRole('radio', { name: 'Whole map' }))
    await frames(1)
    expect(useAppStore.getState().prefs.focusDepth).toBe('all')
    expect(dimmed(container)).toEqual(['c_sorting'])

    fireEvent.click(screen.getByRole('button', { name: 'Toggle focus mode' }))
    await frames(1)
    expect(dimmed(container)).toEqual([])
    expect(screen.getByRole('button', { name: 'Toggle focus mode' })).toHaveAttribute('aria-pressed', 'false')
  })

  // Added by a refinement pass that was stopped before its feature (framing a URL selection) was finished.
  it.skip('at far detail, picking a node on the map keeps the overview; a selection from elsewhere frames it', async () => {
    act(() => useAppStore.getState().setViewport('m_algorithms', { x: 400, y: 300, k: 0.2 }))
    const { container } = renderMap()
    await frames(2)
    const stage = screen.getByTestId('map-viewport')
    expect(container.querySelector('svg.map-svg')!.getAttribute('data-lod')).toBe('far')
    const bfs = node(container, 'c_bfs')
    act(() => bfs.focus())
    fireEvent.keyDown(bfs, { key: 'Enter' })
    await frames(20)
    expect(currentLocation()).toContain('concept=c_bfs')
    expect(stage.getAttribute('data-k')).toBe('0.20')

    // the same selection arriving through the URL (search, a panel link) brings it up to a readable zoom
    await act(() => navigateMap('/map/m_algorithms?concept=c_dijkstra'))
    await frames(30)
    expect(Number(stage.getAttribute('data-k'))).toBeGreaterThanOrEqual(0.8)
  })

  it('Esc clears the selection', async () => {
    const { container } = renderMap('m_algorithms', '?concept=c_bfs')
    await frames(1)
    expect(dimmed(container)).toHaveLength(5)
    fireEvent.keyDown(node(container, 'c_bfs'), { key: 'Escape' })
    await frames(1)
    expect(currentLocation()).not.toContain('concept=')
    expect(dimmed(container)).toEqual([])
  })
})

describe('keyboard', () => {
  it('one node is in the tab order; arrows move between concepts by direction', async () => {
    const { container } = renderMap()
    await frames(1)
    const tabbable = [...container.querySelectorAll('[data-concept-id][tabindex="0"]')]
    expect(tabbable.map((n) => n.getAttribute('data-concept-id'))).toEqual(['c_graph'])
    const graph = node(container, 'c_graph')
    act(() => graph.focus())
    fireEvent.keyDown(graph, { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(node(container, 'c_bfs'))
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' })
    expect(document.activeElement?.getAttribute('data-concept-id')).not.toBe('c_bfs')
  })

  it('Shift+arrow nudges the concept 16 units with one store write', async () => {
    const move = vi.spyOn(useAppStore.getState(), 'moveConcept')
    const { container } = renderMap()
    await frames(1)
    const bfs = node(container, 'c_bfs')
    act(() => bfs.focus())
    fireEvent.keyDown(bfs, { key: 'ArrowRight', shiftKey: true })
    expect(move).toHaveBeenCalledTimes(1)
    expect(move).toHaveBeenCalledWith('c_bfs', 206, 260)
  })

  it('Enter on an edge pill opens the edge editor with its three actions', async () => {
    const { container } = renderMap()
    await frames(1)
    const pill = container.querySelector<SVGGElement>('[data-edge-id="e_alg_3"] [data-edge-label]')!
    expect(pill).toHaveAttribute('aria-label', 'Edit relationship: Shortest Paths — requires — BFS')
    act(() => pill.focus())
    fireEvent.keyDown(pill, { key: 'Enter' })
    await frames(1)
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('Edit relationship')).toBeInTheDocument()
    for (const name of ['Reverse direction', 'Remove connection', 'Save relationship'])
      expect(within(dialog).getByRole('button', { name })).toBeInTheDocument()
  })

  it('openEdgeEditor() opens the editor for an edge by id', async () => {
    renderMap()
    await frames(1)
    act(() => openEdgeEditor('e_alg_1'))
    await frames(1)
    expect(useMapUi.getState().edgeEditor?.edgeId).toBe('e_alg_1')
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
  })

  it('openEdgeEditor() ignores an edge that belongs to another map', async () => {
    renderMap()
    await frames(1)
    const foreign = useAppStore.getState().index.edges.find((e) => e.mapId !== 'm_algorithms')!
    expect(foreign).toBeDefined()
    act(() => openEdgeEditor(foreign.id))
    await frames(2)
    expect(useMapUi.getState().edgeEditor).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('viewport contract (D7)', () => {
  it('data-k follows the zoom once the wheel gesture ends', async () => {
    renderMap()
    await frames(2)
    const stage = screen.getByTestId('map-viewport')
    const svg = document.querySelector('svg.map-svg')!
    const k0 = stage.getAttribute('data-k')
    for (let i = 0; i < 5; i++)
      fireEvent.wheel(stage, { deltaY: -20, deltaMode: 0, ctrlKey: true, clientX: 450, clientY: 320 })
    await frames(1)
    expect(svg.getAttribute('data-gesture')).toBe('zoom')
    expect(stage.getAttribute('data-k')).toBe(k0) // not written mid-gesture
    await act(() => new Promise((r) => setTimeout(r, 200)))
    expect(svg.hasAttribute('data-gesture')).toBe(false)
    expect(stage.getAttribute('data-k')).toMatch(/^\d+\.\d{2}$/)
    expect(Number(stage.getAttribute('data-k'))).toBeGreaterThan(Number(k0))
  })
})

describe('file drops (R7, D7 data-drop-target)', () => {
  const internalDrag = (paths: string[]) => ({
    dataTransfer: {
      types: ['application/x-tou-files'],
      dropEffect: 'none',
      effectAllowed: 'link',
      getData: (t: string) => (t === 'application/x-tou-files' ? JSON.stringify(paths) : ''),
      items: [],
      files: [],
    },
  })

  it('highlights the concept under a dragged file and opens the link at the drop point', async () => {
    const { container } = renderMap()
    await frames(1)
    const dijkstra = node(container, 'c_dijkstra')
    fireEvent.dragOver(dijkstra, internalDrag([BFS_NOTE_PATH]))
    expect(dijkstra.getAttribute('data-drop-target')).toBe('true')
    expect(dijkstra.getAttribute('data-state')).toBe('drop')
    expect(container.querySelectorAll('[data-drop-target="true"]')).toHaveLength(1)
    // (jsdom has no DragEvent, so the drop point's clientX/Y cannot be simulated here; e2e covers the anchor.)
    fireEvent.drop(dijkstra, internalDrag([BFS_NOTE_PATH]))
    expect(dijkstra.getAttribute('data-drop-target')).toBe('false')
    expect(useAppStore.getState().pendingLink).toMatchObject({
      conceptId: 'c_dijkstra',
      files: [{ status: 'inside', path: BFS_NOTE_PATH }],
    })
  })

  it('refuses a drop on empty canvas and says when the file is already linked', async () => {
    const { container } = renderMap()
    await frames(1)
    const stage = screen.getByTestId('map-viewport')
    const over = internalDrag([BFS_NOTE_PATH])
    fireEvent.dragOver(stage, { ...over, clientX: 880, clientY: 30 })
    expect(over.dataTransfer.dropEffect).toBe('none')
    expect(container.querySelectorAll('[data-drop-target="true"]')).toHaveLength(0)

    fireEvent.drop(node(container, 'c_bfs'), internalDrag([BFS_NOTE_PATH]))
    expect(useAppStore.getState().pendingLink).toBeNull()
    expect(useAppStore.getState().toasts.at(-1)).toMatchObject({ kind: 'info', message: TOAST.alreadyLinked })
  })
})

describe('link mode (R7, D26)', () => {
  it('labels targets, focuses the banner, tabs in reading order, and links on Enter', async () => {
    const { container } = renderMap()
    await frames(1)
    act(() => useAppStore.getState().startLinking([BFS_NOTE_PATH]))
    await frames(2)

    const heading = screen.getByRole('heading', { name: 'Choose a concept' })
    expect(document.activeElement).toBe(heading)
    // Banner heading sits before the canvas in the DOM, so one Tab reaches the first target.
    expect(
      heading.compareDocumentPosition(screen.getByTestId('map-viewport')) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()

    for (const id of Object.keys(NAMES)) {
      const n = node(container, id)
      if (id === 'c_bfs' || id === 'c_shortest') {
        expect(n.getAttribute('aria-label')).toBe(`${NAMES[id]}, already linked`)
        expect(n.getAttribute('data-state')).toBe('linked')
      } else {
        expect(n.getAttribute('aria-label')).toBe(`Link file to ${NAMES[id]}`)
        expect(n.getAttribute('data-state')).toBe('target')
      }
      expect(n.getAttribute('data-dimmed')).toBe('false')
    }

    const concepts = useAppStore.getState().index.concepts.filter((c) => c.mapId === 'm_algorithms')
    const order = readingOrder(concepts.map((c) => ({ id: c.id, x: c.x, y: c.y, w: 1, h: 56, r: 16 })))
    const targets = [...container.querySelectorAll('[data-concept-id][tabindex="0"]')].map((n) =>
      n.getAttribute('data-concept-id'),
    )
    expect(targets).toEqual(order.filter((id) => id !== 'c_bfs' && id !== 'c_shortest'))

    fireEvent.keyDown(node(container, 'c_bfs'), { key: 'Enter' })
    expect(useAppStore.getState().toasts.at(-1)).toMatchObject({ kind: 'info', message: TOAST.alreadyLinked })
    expect(useAppStore.getState().pendingLink).toBeNull()

    fireEvent.keyDown(node(container, 'c_dijkstra'), { key: 'Enter' })
    expect(useAppStore.getState().pendingLink).toMatchObject({ conceptId: 'c_dijkstra' })
  })

  it('D26: one Tab from the banner heading reaches the first target; the D7 toolbar stays usable', async () => {
    const user = userEvent.setup()
    const { container } = renderMap()
    await frames(1)
    act(() => useAppStore.getState().startLinking([BFS_NOTE_PATH]))
    await frames(2)
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Choose a concept' }))

    const concepts = useAppStore.getState().index.concepts.filter((c) => c.mapId === 'm_algorithms')
    const first = readingOrder(concepts.map((c) => ({ id: c.id, x: c.x, y: c.y, w: 1, h: 56, r: 16 }))).find(
      (id) => id !== 'c_bfs' && id !== 'c_shortest',
    )!
    await user.tab()
    expect(document.activeElement).toBe(node(container, first))
    expect(document.activeElement).toHaveAccessibleName(`Link file to ${NAMES[first]}`)

    for (const name of ['Cluster concepts', 'Connect', 'Add concept', 'Share'])
      expect(screen.getByRole('button', { name })).toBeVisible()
  })

  it('Cancel leaves link mode and returns focus to what started it', async () => {
    render(
      <MemoryRouter initialEntries={['/map/m_algorithms']}>
        <button type="button" onClick={() => useAppStore.getState().startLinking([BFS_NOTE_PATH])}>
          Link to concept
        </button>
        <MapCanvas mapId="m_algorithms" />
      </MemoryRouter>,
    )
    await frames(1)
    const trigger = screen.getByRole('button', { name: 'Link to concept' })
    act(() => trigger.focus())
    fireEvent.click(trigger)
    await frames(1)
    expect(document.activeElement?.tagName).toBe('H2')
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    await frames(2)
    expect(useAppStore.getState().linking).toBeNull()
    expect(document.activeElement).toBe(trigger)
  })
})

describe('clusters (R8)', () => {
  it('a collapsed unit draws one bubble that names its size', async () => {
    const { container } = renderMap()
    await frames(1)
    act(() => useAppStore.getState().setUnitCollapsed('u_alg_paths', true))
    await frames(1)
    const bubble = container.querySelector('[data-cluster-unit="u_alg_paths"]')!
    expect(bubble).not.toBeNull()
    expect(bubble.getAttribute('aria-label')).toMatch(/^Shortest paths: 3 concepts, \d+ files/)
    expect(node(container, 'c_dijkstra')).toBeNull()
    fireEvent.keyDown(bubble, { key: 'Enter' })
    await frames(1)
    expect(container.querySelector('[data-cluster-unit]')).toBeNull()
    expect(node(container, 'c_dijkstra')).not.toBeNull()
  })

  it('Cluster concepts collapses every unit and toggles back', async () => {
    const { container } = renderMap()
    await frames(1)
    fireEvent.click(screen.getByRole('button', { name: 'Cluster concepts' }))
    await frames(1)
    expect(container.querySelectorAll('[data-cluster-unit]')).toHaveLength(3)
    expect(screen.getByRole('button', { name: 'Cluster concepts' })).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Cluster concepts' }))
    await frames(1)
    expect(container.querySelectorAll('[data-cluster-unit]')).toHaveLength(0)
  })
})

describe('performance (plan 30 §5)', () => {
  it('wheel zoom renders nothing in React and writes the transform once per frame', async () => {
    const onRender = vi.fn()
    render(
      <MemoryRouter initialEntries={['/map/m_algorithms']}>
        <Profiler id="map" onRender={onRender}>
          <MapCanvas mapId="m_algorithms" />
        </Profiler>
      </MemoryRouter>,
    )
    await frames(2)
    const world = document.querySelector('.map-world')!
    const before = world.getAttribute('transform')
    onRender.mockClear()
    const stage = screen.getByTestId('map-viewport')
    for (let i = 0; i < 20; i++)
      fireEvent.wheel(stage, { deltaY: -4, deltaMode: 0, ctrlKey: true, clientX: 450, clientY: 320 })
    await frames(2)
    expect(world.getAttribute('transform')).not.toBe(before)
    expect(onRender).not.toHaveBeenCalled()
    expect(document.querySelector('svg.map-svg')!.getAttribute('data-gesture')).toBe('zoom')
  })
})
