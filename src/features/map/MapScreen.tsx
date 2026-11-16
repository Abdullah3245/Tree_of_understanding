// src/features/map/MapScreen.tsx — /map/:mapId (W2): the canvas and its side panel. The panel follows the URL
// (`?concept=` → ConceptPanel, `&file=` → FilePanel, neither → OverviewPanel); a stale id falls back to the overview.
// The panel is resizable (320–480 px, saved in prefs.panelSizes.detail) by pointer or arrow keys. Below 1360 px the
// untouched default opens at 320 px so the map keeps a readable zoom. On a narrow window (a phone, or 200 % browser
// zoom) the panel becomes a sheet over the bottom of the map instead of stacking under it and squeezing the map into a
// strip: it opens for a concept or a file and can be closed; "Details" brings the overview back.
import {
  useCallback,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { useNavigate } from 'react-router'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { ChevronDown, Network, PanelBottomOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ConceptPanel, OverviewPanel } from '@/features/concept'
import { usePanelNav } from '@/features/concept/nav'
import { FilePanel } from '@/features/file'
import { LinkThread } from '@/features/linking'
import { MapCanvas } from '@/features/map'
import { useScrollFade } from '@/hooks/use-scroll-fade'
import type { Id } from '@/lib/model/types'
import { EASE } from '@/lib/motion'
import { useAppStore } from '@/lib/store'
import { useView } from '@/lib/store/hooks'

export interface MapScreenProps {
  mapId: Id
}

const PANEL_MIN = 320
const PANEL_MAX = 480
const PANEL_DEFAULT = 380 // plan 60 §6.2; also DEFAULT_PREFERENCES.panelSizes.detail
const PANEL_STEP = 16
const clampWidth = (w: number) => Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.round(w)))
const RANK = { overview: 0, concept: 1, file: 2 } as const
/** Below this window width the untouched default panel opens at PANEL_MIN. Written as max-width so a test
 *  environment without matchMedia keeps the desktop layout. */
const COMPACT_QUERY = '(max-width: 84.99rem)'
/** Below Tailwind's `md` the panel is a bottom sheet over the map. */
const SHEET_QUERY = '(max-width: 47.99rem)'

function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined
      const list = window.matchMedia(query)
      list.addEventListener?.('change', notify)
      return () => list.removeEventListener?.('change', notify)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia(query).matches,
    () => false,
  )
}
type PanelKind = keyof typeof RANK

export function MapScreen({ mapId }: MapScreenProps) {
  const view = useView()
  const navigate = useNavigate()
  const { conceptParam, fileParam, closeFile } = usePanelNav()
  const reduce = useReducedMotion()
  const stored = useAppStore((s) => s.prefs.panelSizes.detail)
  const compact = useMedia(COMPACT_QUERY)
  const sheet = useMedia(SHEET_QUERY)
  const untouched = !stored || stored === PANEL_DEFAULT
  const width = clampWidth(untouched ? (compact ? PANEL_MIN : PANEL_DEFAULT) : stored)
  const asideRef = useRef<HTMLElement>(null)
  const drag = useRef<{ x: number; w: number; next: number } | null>(null)
  const asideId = useId()
  const { ref: scrollRef, edges, onScroll } = useScrollFade<HTMLDivElement>()

  const map = view.mapById.get(mapId)
  const conceptId = conceptParam && view.conceptById.get(conceptParam)?.mapId === mapId ? conceptParam : null
  const filePath = fileParam && view.fileByPath.has(fileParam) ? fileParam : null
  const kind: PanelKind = filePath ? 'file' : conceptId ? 'concept' : 'overview'
  const panelKey = `${kind}:${filePath ?? conceptId ?? mapId}`

  // Direction of the panel switch (forward = deeper): derived from the previous panel while rendering.
  const [prev, setPrev] = useState({ key: panelKey, kind, dir: 1 })
  if (prev.key !== panelKey) setPrev({ key: panelKey, kind, dir: RANK[kind] >= RANK[prev.kind] ? 1 : -1 })
  const dir = prev.key === panelKey ? prev.dir : RANK[kind] >= RANK[prev.kind] ? 1 : -1

  // Sheet mode: open whenever a concept or file is chosen; closing hides it until the next choice.
  const [sheetClosedFor, setSheetClosedFor] = useState<string | null>(`overview:${mapId}`)
  const sheetOpen = !sheet || sheetClosedFor !== panelKey

  if (!map) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center bg-canvas">
        <EmptyState
          size="page"
          icon={Network}
          title="This map no longer exists."
          body="It may have been deleted or renamed in another tab. Your files are untouched."
          action={<Button onClick={() => navigate('/')}>Go home</Button>}
        />
      </div>
    )
  }

  const commit = (w: number) => {
    const prefs = useAppStore.getState().prefs
    const next = clampWidth(w)
    if (next !== prefs.panelSizes.detail)
      useAppStore.getState().setPrefs({ panelSizes: { ...prefs.panelSizes, detail: next } })
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, w: width, next: width }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    d.next = clampWidth(d.w + (d.x - e.clientX)) // the panel is on the right: dragging left widens it
    asideRef.current?.style.setProperty('--detail-w', `${d.next}px`)
    e.currentTarget.setAttribute('aria-valuenow', String(d.next))
  }
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    drag.current = null
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    commit(d.next)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? PANEL_STEP * 4 : PANEL_STEP
    const next =
      e.key === 'ArrowLeft'
        ? width + step
        : e.key === 'ArrowRight'
          ? width - step
          : e.key === 'Home'
            ? PANEL_MIN
            : e.key === 'End'
              ? PANEL_MAX
              : null
    if (next === null) return
    e.preventDefault()
    commit(next)
  }

  const backFromFile = () => closeFile()

  // Plan 60 §3 panel swap: the outgoing panel only fades (100 ms); the incoming one fades in from x ±12 (200 ms;
  // −12 when going back). Reduced motion: opacity only.
  const offset = reduce ? 0 : 12
  const variants = {
    enter: (d: number) => ({ opacity: 0, x: d * offset }),
    center: { opacity: 1, x: 0, transition: { duration: 0.2, ease: EASE.out } },
    exit: { opacity: 0, transition: { duration: 0.1, ease: EASE.in } },
  }

  const mask =
    edges.start || edges.end
      ? `linear-gradient(to bottom, ${edges.start ? 'transparent' : 'black'} 0, black 32px, black calc(100% - 32px), ${edges.end ? 'transparent' : 'black'} 100%)`
      : undefined

  return (
    <div className="relative flex min-h-0 flex-1 flex-col md:flex-row" data-testid="map-screen">
      <div className="relative min-h-0 min-w-0 flex-1">
        <MapCanvas key={mapId} mapId={mapId} />
      </div>

      <div
        role="separator"
        tabIndex={0}
        aria-label="Resize side panel"
        aria-orientation="vertical"
        aria-controls={asideId}
        aria-valuemin={PANEL_MIN}
        aria-valuemax={PANEL_MAX}
        aria-valuenow={width}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onKeyDown={onKeyDown}
        className="group/sep relative z-(--z-map-overlay) -mx-1.5 hidden w-3 shrink-0 cursor-col-resize touch-none outline-none md:block"
      >
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-line transition-[width,background-color] group-hover/sep:w-0.5 group-hover/sep:bg-blue-300 group-focus-visible/sep:w-0.5 group-focus-visible/sep:bg-focus"
        />
      </div>

      {sheet && !sheetOpen && (
        <Button
          variant="secondary"
          size="sm"
          className="absolute bottom-16 left-1/2 z-(--z-map-overlay) -translate-x-1/2 shadow-md"
          aria-controls={asideId}
          aria-expanded={false}
          onClick={() => setSheetClosedFor(null)}
        >
          <PanelBottomOpen aria-hidden="true" strokeWidth={1.75} />
          Details
        </Button>
      )}

      <aside
        ref={asideRef}
        id={asideId}
        aria-label="Details"
        hidden={!sheetOpen}
        style={{ '--detail-w': `${width}px` } as CSSProperties}
        className={
          sheet
            ? 'absolute inset-x-0 bottom-0 z-(--z-map-overlay) flex max-h-[min(70%,32rem)] min-h-0 flex-col rounded-t-xl border-t border-line bg-surface shadow-lg'
            : 'flex min-h-0 w-full shrink-0 flex-col border-t border-line bg-surface md:w-(--detail-w) md:border-t-0 md:border-l'
        }
      >
        {sheet && (
          // A labelled handle, not a second ×: the panel inside has its own close (clear the selection).
          <div className="flex shrink-0 justify-center border-b border-line px-2 py-1">
            <Button
              variant="ghost"
              size="sm"
              className="text-ink-muted"
              aria-controls={asideId}
              aria-expanded
              onClick={() => setSheetClosedFor(panelKey)}
            >
              <ChevronDown aria-hidden="true" strokeWidth={1.75} />
              Hide details
            </Button>
          </div>
        )}
        <div
          ref={scrollRef}
          onScroll={onScroll}
          className="min-h-0 flex-1 scroll-thin overflow-x-hidden overflow-y-auto"
          style={{ maskImage: mask, WebkitMaskImage: mask }}
        >
          <AnimatePresence mode="wait" initial={false} custom={dir}>
            <motion.div
              key={panelKey}
              custom={dir}
              variants={variants}
              initial="enter"
              animate="center"
              exit="exit"
              className="flex min-h-full flex-col"
            >
              {kind === 'file' && filePath ? (
                <FilePanel path={filePath} onBack={backFromFile} />
              ) : kind === 'concept' && conceptId ? (
                <ConceptPanel mapId={mapId} conceptId={conceptId} />
              ) : (
                <OverviewPanel mapId={mapId} />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </aside>

      <LinkThread />
    </div>
  )
}
