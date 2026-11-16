// src/features/map/test-utils.tsx — test-only helpers for the map engine tests (never imported by the app): the bundled
// course sample in the store, a router around the canvas, a stage with a real size, and the pointer events jsdom lacks.
import { act, render } from '@testing-library/react'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { vi } from 'vitest'
import { createSampleProvider } from '@/lib/fs/sampleProvider'
import { DEFAULT_PREFERENCES, type Preferences } from '@/lib/model/types'
import { courseDataset } from '@/lib/sample/datasets/course'
import { useAppStore } from '@/lib/store'
import { T0 } from '@/test/fixtures'
import { MapCanvas } from '@/features/map/MapCanvas'
import { useMapUi } from '@/features/map/mapUiStore'

export const STAGE = { width: 900, height: 640 }

export async function hydrateCourse(prefs: Partial<Preferences> = {}) {
  const provider = createSampleProvider(courseDataset, {
    anchor: T0,
    imports: { list: async () => [], put: async () => undefined },
  })
  const scan = await provider.scan()
  act(() => {
    useAppStore.getState().hydrate({
      source: provider.source,
      index: courseDataset.buildIndex(scan.files),
      scan,
      local: { recent: [], viewports: {}, expanded: {} },
      prefs: { ...DEFAULT_PREFERENCES, ...prefs },
      connection: 'connected',
    })
    useAppStore.setState({ linking: null, pendingLink: null, lastLinked: null, readOnly: false })
    useMapUi.getState().reset()
    useMapUi.setState({ focusEnabled: true })
  })
}

/** jsdom has no layout: the stage answers 900 × 640, everything else keeps jsdom's zero rect. */
export function stubLayout() {
  const original = Element.prototype.getBoundingClientRect
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.getAttribute('data-testid') === 'map-viewport')
      return {
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        right: STAGE.width,
        bottom: STAGE.height,
        ...STAGE,
        toJSON: () => ({}),
      }
    return original.call(this)
  })
}

/** jsdom has no PointerEvent: a MouseEvent that carries pointerId / pointerType is all React needs. */
export function installPointerEvent() {
  if (typeof window.PointerEvent === 'function') return
  class PointerEventShim extends MouseEvent {
    pointerId: number
    pointerType: string
    isPrimary: boolean
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerId = init.pointerId ?? 1
      this.pointerType = init.pointerType ?? 'mouse'
      this.isPrimary = init.isPrimary ?? true
    }
  }
  window.PointerEvent = PointerEventShim as unknown as typeof PointerEvent
}

let router: ReturnType<typeof createMemoryRouter> | null = null
/** Path and query of the router the last renderMap() created (the selection lives in `?concept=`). */
export const currentLocation = () =>
  router ? router.state.location.pathname + router.state.location.search : ''
/** Navigates the router the last renderMap() created, as a selection from outside the map would (search, a link). */
export const navigateMap = (to: string) => router?.navigate(to, { replace: true })

export function renderMap(mapId = 'm_algorithms', search = '') {
  router = createMemoryRouter([{ path: '/map/:mapId', element: <MapCanvas key={mapId} mapId={mapId} /> }], {
    initialEntries: [`/map/${mapId}${search}`],
  })
  return render(<RouterProvider router={router} />)
}

/** Waits for the frames the viewport controller and the focus timer schedule. */
export async function frames(n = 2) {
  for (let i = 0; i < n; i++) await act(() => new Promise((r) => setTimeout(r, 20)))
}

export function pointer(
  target: Element,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  x: number,
  y: number,
  extra: PointerEventInit = {},
) {
  act(() => {
    target.dispatchEvent(
      new window.PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        clientX: x,
        clientY: y,
        pointerId: 1,
        button: type === 'pointermove' ? -1 : 0,
        buttons: type === 'pointerup' || type === 'pointercancel' ? 0 : 1,
        ...extra,
      }),
    )
  })
}
