// src/app/Topbar.tsx — plan 60 §5 topbar: breadcrumb, Map / Folders view tabs, the ⌘K search trigger, the search
// filters button (PLAN D15), Undo / Redo and the help guide.
import {
  ChevronRight,
  CircleHelp,
  FolderClosed,
  Network,
  Redo2,
  Search,
  SlidersHorizontal,
  Undo2,
} from 'lucide-react'
import { motion } from 'motion/react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { WithTooltip } from '@/components/ui/tooltip'
import { countFilterTokens, type RouteInfo } from '@/app/routeInfo'
import { shell, useShellStore } from '@/app/shellStore'
import { HISTORY, SEARCH } from '@/lib/copy'
import { DURATION, EASE } from '@/lib/motion'
import { parseQuery } from '@/lib/search'
import { actions, useCanRedo, useCanUndo } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'

export interface TopbarProps {
  route: RouteInfo
}

export function Topbar({ route }: TopbarProps) {
  return (
    <header
      data-slot="topbar"
      // A size container (`topbar`): below 48rem (200 % zoom, narrow windows) the breadcrumb keeps only the current
      // place and the search trigger becomes an icon, so the controls on the right never print over the crumbs.
      className="@container/topbar flex h-(--topbar-h) min-w-0 items-center gap-3 border-b border-line bg-canvas px-5"
    >
      <Breadcrumb route={route} />
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {route.kind === 'map' && <ViewTabs view={route.view} />}
        <SearchTrigger />
        <FiltersButton route={route} />
        <span aria-hidden="true" className="mx-1 h-6 w-px bg-line" />
        <HistoryButtons />
        <WithTooltip label="Open guide" keys="?">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Open guide"
            onClick={() => shell().openDialog({ kind: 'help' })}
          >
            <CircleHelp aria-hidden="true" strokeWidth={1.75} />
          </Button>
        </WithTooltip>
      </div>
    </header>
  )
}

function Breadcrumb({ route }: { route: RouteInfo }) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 flex-1 overflow-hidden">
      <ol className="flex min-w-0 items-center gap-1.5 text-sm">
        {route.crumbs.map((crumb, i) => {
          const last = i === route.crumbs.length - 1
          return (
            <li
              key={`${crumb.label}-${i}`}
              className={cn('flex items-center gap-1.5', last ? 'min-w-0' : '@max-[48rem]/topbar:hidden')}
            >
              {crumb.to && !last ? (
                <Link
                  to={crumb.to}
                  className="shrink-0 rounded-sm text-ink-muted underline-offset-4 transition-colors hover:text-ink hover:underline"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span aria-current={last ? 'page' : undefined} className="truncate font-bold text-ink">
                  {crumb.label}
                </span>
              )}
              {!last && (
                <ChevronRight
                  className="size-4 shrink-0 text-mist-500"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

const VIEWS = [
  { value: 'map', label: 'Map', icon: Network },
  { value: 'folders', label: 'Folders', icon: FolderClosed },
] as const

/** Map / Folders: a segmented control whose white indicator slides between the two (plan 60 §3, 240 ms). */
function ViewTabs({ view }: { view: 'map' | 'folders' }) {
  const [params, setParams] = useSearchParams()
  const select = (next: string) => {
    if (next === view) return
    const p = new URLSearchParams(params)
    if (next === 'folders') p.set('view', 'folders')
    else p.delete('view')
    setParams(p)
  }
  return (
    <Tabs value={view} onValueChange={select} activationMode="manual">
      <TabsList variant="segmented" aria-label="View mode">
        {VIEWS.map(({ value, label, icon: Icon }) => (
          <TabsTrigger
            key={value}
            value={value}
            // There is no TabsContent: the routed screen in <main> is the panel, so point the tab at it instead of
            // at a Radix content id that never renders.
            aria-controls="main"
            className="relative isolate data-[state=active]:bg-transparent data-[state=active]:shadow-none"
          >
            {view === value && (
              <motion.span
                layoutId="view-tab"
                aria-hidden="true"
                className="absolute inset-0 -z-10 rounded-sm bg-surface shadow-xs"
                transition={{ duration: DURATION.moderate, ease: EASE.out }}
              />
            )}
            <Icon aria-hidden="true" strokeWidth={1.75} />
            {label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}

function SearchTrigger() {
  const open = useShellStore((s) => s.paletteOpen)
  return (
    <button
      type="button"
      aria-label={SEARCH.label}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-keyshortcuts="Meta+K Control+K"
      onClick={() => shell().setPaletteOpen(true)}
      className="group/search flex h-9 w-[280px] min-w-0 shrink cursor-text items-center gap-2 rounded-md border border-input bg-surface pr-1.5 pl-3 text-left text-sm text-ink-muted shadow-xs transition-colors hover:border-mist-700 max-desk:w-[220px] desk:w-[280px] @max-[48rem]/topbar:w-9 @max-[48rem]/topbar:justify-center @max-[48rem]/topbar:px-0"
    >
      <Search className="size-4 shrink-0 text-mist-700" strokeWidth={1.75} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate @max-[48rem]/topbar:hidden">{SEARCH.placeholder}</span>
      <Kbd keys="mod+k" aria-hidden="true" className="@max-[48rem]/topbar:hidden" />
    </button>
  )
}

function FiltersButton({ route }: { route: RouteInfo }) {
  const navigate = useNavigate()
  const location = useLocation()
  const open = useShellStore((s) => s.filtersOpen)
  const q = route.kind === 'library' ? (new URLSearchParams(location.search).get('q') ?? '') : ''
  const count = countFilterTokens(q, parseQuery)
  const label = count > 0 ? `${SEARCH.filtersButton} (${count} active)` : SEARCH.filtersButton
  const onClick = () => {
    if (route.kind !== 'library') navigate('/library/all')
    shell().setFiltersOpen(true)
  }
  return (
    <WithTooltip label={SEARCH.filtersButton}>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={onClick}
        className="relative"
      >
        <SlidersHorizontal aria-hidden="true" strokeWidth={1.75} />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute -top-0.5 -right-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-xs leading-none font-bold text-white tabular-nums"
          >
            {count}
          </span>
        )}
      </Button>
    </WithTooltip>
  )
}

function HistoryButtons() {
  const canUndo = useCanUndo()
  const canRedo = useCanRedo()
  return (
    <div className="flex items-center gap-0.5">
      <WithTooltip label={HISTORY.undo} keys={HISTORY.undoShortcut}>
        <span className="inline-flex">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={HISTORY.undo}
            disabled={!canUndo}
            onClick={() => actions().undo()}
          >
            <Undo2 aria-hidden="true" strokeWidth={1.75} />
          </Button>
        </span>
      </WithTooltip>
      <WithTooltip label={HISTORY.redo} keys={HISTORY.redoShortcut}>
        <span className="inline-flex">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={HISTORY.redo}
            disabled={!canRedo}
            onClick={() => actions().redo()}
          >
            <Redo2 aria-hidden="true" strokeWidth={1.75} />
          </Button>
        </span>
      </WithTooltip>
    </div>
  )
}
