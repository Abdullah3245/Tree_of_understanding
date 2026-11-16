// src/app/AppShell.tsx — the application shell (plan 60 §5): sidebar | topbar / main / status bar, plus everything that
// is mounted once for the whole app — toasts, the ⌘K palette (W4, PLAN D2), the relationship popover (W2, PLAN D1),
// the shell dialogs, the workspace gate and the external-change dialog (W6), global shortcuts and help tracking.
// PrivacyGate (W5) wraps the router in App.tsx, so nothing here renders while the app is locked (PLAN D14).
import * as React from 'react'
import { motion } from 'motion/react'
import { Outlet, useLocation } from 'react-router'
import { TooltipProvider } from '@/components/ui/tooltip'
import { RelationshipPopover } from '@/features/linking'
import { useDemoRouteGuard } from '@/features/privacy'
import { CommandPalette } from '@/features/search'
import { ExternalChangeDialog, WorkspaceGate } from '@/features/workspace'
import { ConnectionBanner } from '@/app/ConnectionBanner'
import { DialogHost } from '@/app/DialogHost'
import { ScreenBoundary, SlotBoundary } from '@/app/ErrorBoundary'
import { describeRoute, type RouteInfo } from '@/app/routeInfo'
import { shell, useShellStore } from '@/app/shellStore'
import { useGlobalShortcuts } from '@/app/shortcuts'
import { Sidebar } from '@/app/Sidebar'
import { clampSidebar } from '@/app/sidebarSize'
import { StatusBar } from '@/app/StatusBar'
import { Toaster } from '@/app/Toaster'
import { Topbar } from '@/app/Topbar'
import { DESK_QUERY, useMediaQuery } from '@/app/useMediaQuery'
import { useHelpTracker } from '@/app/useHelpTracker'
import { enter } from '@/lib/motion'
import { useSearchStatus } from '@/lib/search'
import { useAppStore } from '@/lib/store'
import { actions } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'

/** Screens that manage their own scrolling (canvas, virtual lists) get a bounded column; the rest scroll in main. */
const BOUNDED: ReadonlySet<RouteInfo['kind']> = new Set(['map', 'library'])

export function AppShell() {
  const location = useLocation()
  const wide = useMediaQuery(DESK_QUERY)
  const rail = useShellStore((s) => s.rail)
  const width = clampSidebar(useAppStore((s) => s.prefs.panelSizes.sidebar))
  const expanded = rail === 'open' || (rail === 'auto' && wide)
  const inlineFull = expanded && wide
  const overlay = expanded && !wide
  const rootRef = React.useRef<HTMLDivElement>(null)
  const wideRef = React.useRef(wide)
  React.useLayoutEffect(() => {
    wideRef.current = wide
  }, [wide])

  const mapName = useMapNameLookup()
  const route = React.useMemo(
    () => describeRoute(location.pathname, location.search, mapName),
    [location.pathname, location.search, mapName],
  )

  const toggleSidebar = React.useCallback(() => {
    const s = shell()
    const isWide = wideRef.current
    const isExpanded = s.rail === 'open' || (s.rail === 'auto' && isWide)
    // Wide: full ↔ rail ('auto' is full there). Narrow: rail ↔ overlay. 'open' is only ever the narrow overlay, so
    // making the window narrower never pops an overlay over the content by itself.
    if (isWide) s.setRail(isExpanded ? 'closed' : 'auto')
    else s.setRail(isExpanded ? 'auto' : 'open')
  }, [])
  useGlobalShortcuts({ toggleSidebar })
  useHelpTracker()
  useDemoRouteGuard() // Demo mode: a ?file= that names a private file is dropped from the URL (plan 50 §2.2)
  useFileDropGuard()
  const searchStatus = useSearchStatus()

  React.useEffect(() => {
    document.title = route.title
  }, [route.title])

  // The overlay sidebar closes when the student navigates, and when the window crosses the 1200 px breakpoint.
  React.useEffect(() => {
    if (shell().rail === 'open') shell().setRail('auto')
  }, [location.pathname, wide])

  // The topbar filter button (D15) opens Library's filter popover through `filtersOpen`. Leaving the Library unmounts
  // the popover without an onOpenChange, so clear the flag here or the next Library visit would open it unasked.
  const previousKind = React.useRef(route.kind)
  React.useEffect(() => {
    if (previousKind.current === 'library' && route.kind !== 'library') shell().setFiltersOpen(false)
    previousKind.current = route.kind
  }, [route.kind])

  const previewWidth = React.useCallback((w: number) => {
    rootRef.current?.style.setProperty('--sidebar-w', `${w}px`)
  }, [])
  const commitWidth = React.useCallback((w: number) => {
    const prefs = useAppStore.getState().prefs
    rootRef.current?.style.setProperty('--sidebar-w', `${w}px`)
    if (prefs.panelSizes.sidebar !== w)
      actions().setPrefs({ panelSizes: { ...prefs.panelSizes, sidebar: w } })
  }, [])

  // Remount (and fade in) per screen. Settings is one page whose `:section` only scrolls, so it keeps one key.
  const routeKey =
    route.kind === 'map'
      ? `${location.pathname}:${route.view}`
      : route.kind === 'settings'
        ? '/settings'
        : location.pathname
  const bounded = BOUNDED.has(route.kind)

  // A new screen starts at its top: main is one scroller shared by every screen, so without this the next screen opens
  // at the scroll position the last one was left at. Runs before the screens' own effects (Settings' section scroll).
  const mainRef = React.useRef<HTMLElement>(null)
  React.useLayoutEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0
  }, [routeKey])

  return (
    <TooltipProvider>
      <div
        ref={rootRef}
        data-slot="app-shell"
        data-sidebar={inlineFull ? 'full' : 'rail'}
        className={cn(
          'grid h-dvh overflow-hidden bg-canvas text-ink',
          inlineFull
            ? 'grid-cols-[var(--sidebar-w)_minmax(0,1fr)]'
            : 'grid-cols-[var(--rail-w)_minmax(0,1fr)]',
        )}
        style={{ '--sidebar-w': `${width}px` } as React.CSSProperties}
      >
        <SkipLink />
        <Sidebar
          variant={inlineFull ? 'full' : 'rail'}
          width={width}
          onToggle={toggleSidebar}
          onResizePreview={previewWidth}
          onResizeCommit={commitWidth}
        />
        {overlay && <SidebarOverlay width={width} onClose={toggleSidebar} />}

        <div className="grid min-h-0 min-w-0 grid-rows-[var(--topbar-h)_minmax(0,1fr)_var(--statusbar-h)]">
          <Topbar route={route} />
          <main
            ref={mainRef}
            id="main"
            tabIndex={-1}
            data-route={route.kind}
            className="relative flex min-h-0 min-w-0 scroll-thin flex-col overflow-y-auto outline-none"
          >
            <ConnectionBanner />
            <motion.div
              key={routeKey}
              className={cn('flex min-w-0 flex-1 flex-col', bounded && 'min-h-0')}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={enter()}
            >
              <ScreenBoundary resetKey={routeKey}>
                <Outlet />
              </ScreenBoundary>
            </motion.div>
          </main>
          <StatusBar />
        </div>
      </div>

      <Toaster />
      <SlotBoundary name="command-palette">
        <CommandPalette />
      </SlotBoundary>
      <SlotBoundary name="relationship-popover">
        <RelationshipPopover />
      </SlotBoundary>
      <DialogHost />
      <SlotBoundary name="workspace-gate">
        <WorkspaceGate search={searchStatus} />
      </SlotBoundary>
      <SlotBoundary name="external-change">
        <ExternalChangeDialog />
      </SlotBoundary>
    </TooltipProvider>
  )
}

/** A stable map-name lookup that changes only when a map is added, removed or renamed. */
function useMapNameLookup(): (id: string) => string | undefined {
  const maps = useAppStore((s) => s.index.maps)
  return React.useMemo(() => {
    const byId = new Map(maps.map((m) => [m.id, m.name]))
    return (id: string) => byId.get(id)
  }, [maps])
}

/**
 * A file dragged in from the desktop and dropped where nothing accepts it (beside the Add files drop zone, on the
 * sidebar…) would make the browser open it in this tab and leave the app. Targets that accept files call
 * preventDefault themselves, so only drags nothing handled get the "no drop" cursor here.
 */
function useFileDropGuard(): void {
  React.useEffect(() => {
    const carriesFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
    const onDragOver = (e: DragEvent) => {
      if (e.defaultPrevented || !carriesFiles(e)) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
    }
    const onDrop = (e: DragEvent) => {
      if (!e.defaultPrevented && carriesFiles(e)) e.preventDefault()
    }
    window.addEventListener('dragover', onDragOver)
    window.addEventListener('drop', onDrop)
    return () => {
      window.removeEventListener('dragover', onDragOver)
      window.removeEventListener('drop', onDrop)
    }
  }, [])
}

/** First focusable element; visible only on focus. A hash link would be read as a route by the HashRouter. */
function SkipLink() {
  return (
    <a
      href="#main"
      onClick={(e) => {
        e.preventDefault()
        const main = document.getElementById('main')
        main?.focus()
        main?.scrollTo?.({ top: 0 })
      }}
      className="fixed top-2 left-2 z-(--z-tooltip) -translate-y-16 rounded-md bg-inverse px-3 py-2 text-sm font-bold text-inverse-foreground shadow-md transition-transform focus-visible:translate-y-0"
    >
      Skip to content
    </a>
  )
}

/** Below 1200 px the full sidebar opens over the rail; Esc, an outside click or navigation closes it. */
function SidebarOverlay({ width, onClose }: { width: number; onClose(): void }) {
  const ref = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    ref.current?.querySelector<HTMLElement>('nav a, nav button')?.focus()
    return () => {
      if (previous && document.contains(previous)) previous.focus()
    }
  }, [])
  return (
    <>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-(--z-rail-overlay) bg-mist-950/20"
        onPointerDown={onClose}
        data-slot="sidebar-backdrop"
      />
      <motion.div
        ref={ref}
        role="dialog"
        aria-label="Sidebar"
        className="fixed inset-y-0 left-0 z-(--z-rail-overlay) w-(--sidebar-w) shadow-lg"
        initial={{ x: -16, opacity: 0 }}
        animate={{ x: 0, opacity: 1 }}
        transition={enter()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
      >
        <Sidebar variant="full" overlay width={width} onToggle={onClose} />
      </motion.div>
    </>
  )
}
