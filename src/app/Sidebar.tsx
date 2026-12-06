// src/app/Sidebar.tsx — plan 60 §5 sidebar: brand, workspace nav (Home, maps, Library), Demo mode card, the light /
// dark switch and the profile menu. Two renderings share every item: `full` (224–320 px, resizable) and `rail` (64 px
// icons with tooltips).
import * as React from 'react'
import {
  ChevronsUpDown,
  CircleHelp,
  Clock3,
  Files,
  FolderOpen,
  House,
  LockKeyhole,
  Moon,
  PanelLeft,
  PanelLeftClose,
  Plus,
  Settings,
  Shield,
  ShieldCheck,
  Star,
  Sun,
  Unlink,
  type LucideIcon,
} from 'lucide-react'
import { NavLink, useMatch, useNavigate, useResolvedPath } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { BrandMark } from '@/components/ui/brand-mark'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { iconByName } from '@/components/ui/icons'
import { Switch } from '@/components/ui/switch'
import { WithTooltip } from '@/components/ui/tooltip'
import { LOCK_SHORTCUT, PrivacyCard, lockNow, useLockAvailable } from '@/features/privacy'
import { SETTINGS_COPY } from '@/features/privacy/copy'
import { shell } from '@/app/shellStore'
import { SETTINGS_HOME } from '@/app/shortcuts'
import { SIDEBAR_DEFAULT, SIDEBAR_MAX, SIDEBAR_MIN, clampSidebar } from '@/app/sidebarSize'
import { APP_NAME } from '@/lib/copy'
import { workspace } from '@/lib/persist'
import { identityOf } from '@/lib/privacy'
import { selectView, useAppStore } from '@/lib/store'
import { useMaps, useView } from '@/lib/store/hooks'
import { useResolvedTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { useShallow } from 'zustand/react/shallow'

export interface SidebarProps {
  variant: 'full' | 'rail'
  /** Full sidebar shown over the rail below 1200 px: no resize handle, Esc / outside click closes it. */
  overlay?: boolean
  width: number
  onToggle(): void
  /** Live width while dragging (written to a CSS variable by the shell, no React render per frame). */
  onResizePreview?(width: number): void
  onResizeCommit?(width: number): void
  className?: string
}

export function Sidebar({
  variant,
  overlay = false,
  width,
  onToggle,
  onResizePreview,
  onResizeCommit,
  className,
}: SidebarProps) {
  const rail = variant === 'rail'
  return (
    <div
      data-slot="sidebar"
      data-variant={variant}
      data-overlay={overlay || undefined}
      className={cn('relative flex h-full min-h-0 flex-col border-r border-line bg-muted', className)}
    >
      <SidebarHeader rail={rail} onToggle={onToggle} overlay={overlay} />
      <WorkspaceNav rail={rail} />
      <SidebarFooter rail={rail} />
      {!rail && !overlay && onResizePreview && onResizeCommit && (
        <ResizeHandle width={width} onPreview={onResizePreview} onCommit={onResizeCommit} />
      )}
    </div>
  )
}

/* ── header ── */
function SidebarHeader({ rail, overlay, onToggle }: { rail: boolean; overlay: boolean; onToggle(): void }) {
  const navigate = useNavigate()
  if (rail) {
    return (
      <div className="flex shrink-0 flex-col items-center gap-1 pt-3 pb-2">
        <WithTooltip label={APP_NAME} side="right">
          <button
            type="button"
            onClick={() => navigate('/')}
            aria-label={`${APP_NAME} home`}
            className="inline-flex size-10 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-mist-200"
          >
            <BrandMark />
          </button>
        </WithTooltip>
        <WithTooltip label="Expand sidebar" keys="mod+\" side="right">
          <Button variant="ghost" size="icon-sm" onClick={onToggle} aria-label="Expand sidebar">
            <PanelLeft aria-hidden="true" strokeWidth={1.75} />
          </Button>
        </WithTooltip>
      </div>
    )
  }
  return (
    <div className="group/header flex h-(--topbar-h) shrink-0 items-center gap-1 pr-2 pl-3">
      <button
        type="button"
        onClick={() => navigate('/')}
        aria-label={`${APP_NAME} home`}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left transition-colors hover:bg-mist-200/70"
      >
        <BrandMark />
        <span className="truncate font-display text-lg text-ink">{APP_NAME}</span>
      </button>
      <WithTooltip label={overlay ? 'Close sidebar' : 'Collapse sidebar'} keys="mod+\" side="right">
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={onToggle}
          aria-label={overlay ? 'Close sidebar' : 'Collapse sidebar'}
          className={cn(
            'text-mist-700',
            !overlay &&
              'opacity-0 group-focus-within/header:opacity-100 group-hover/header:opacity-100 focus-visible:opacity-100',
          )}
        >
          <PanelLeftClose aria-hidden="true" strokeWidth={1.75} />
        </Button>
      </WithTooltip>
    </div>
  )
}

/* ── nav ── */
interface NavItemProps {
  to: string
  end?: boolean
  icon: LucideIcon
  label: string
  count?: number
  countLabel?: string
  starred?: boolean
  rail: boolean
}

function NavItem({ to, end, icon: Icon, label, count, countLabel, starred, rail }: NavItemProps) {
  // The active state is resolved here, not through NavLink's className function: in the rail the link sits inside
  // a Radix `TooltipTrigger asChild`, whose Slot merges className as a string and would stringify the function.
  const resolved = useResolvedPath(to)
  const isActive = useMatch({ path: resolved.pathname, end: end ?? false }) !== null
  const link = (
    <NavLink
      to={to}
      end={end}
      aria-label={rail ? label : undefined}
      className={cn(
        'group/nav relative flex items-center rounded-md text-sm text-ink transition-colors',
        rail ? 'size-10 justify-center' : 'h-9 gap-2.5 px-2.5',
        isActive ? 'bg-surface font-bold shadow-xs' : 'hover:bg-mist-200',
      )}
    >
      <Icon
        className={cn('size-[18px] shrink-0', isActive ? 'text-blue-600' : 'text-mist-600')}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      {!rail && (
        <>
          <span className="min-w-0 flex-1 truncate">{label}</span>
          {starred && (
            <>
              <Star
                className="size-3 shrink-0 fill-blue-600 text-blue-600"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="sr-only">(favorite)</span>
            </>
          )}
          {count !== undefined && (
            <span
              className={cn(
                'shrink-0 text-xs tabular-nums',
                isActive ? 'font-bold text-ink' : 'font-normal text-ink-muted',
              )}
              title={countLabel}
            >
              {count}
            </span>
          )}
        </>
      )}
      {rail && starred && (
        <span aria-hidden="true" className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-action" />
      )}
    </NavLink>
  )
  if (!rail) return link
  return (
    <WithTooltip label={count !== undefined ? `${label} · ${count}` : label} side="right">
      {link}
    </WithTooltip>
  )
}

function GroupLabel({
  children,
  rail,
  action,
}: {
  children: string
  rail: boolean
  action?: React.ReactNode
}) {
  if (rail) return <div className="mx-auto my-2 h-px w-8 bg-mist-300" role="separator" />
  return (
    <div className="mt-5 mb-1 flex h-8 items-center justify-between pr-1 pl-2.5">
      <h2 className="text-xs font-bold text-ink-muted">{children}</h2>
      {action}
    </div>
  )
}

function WorkspaceNav({ rail }: { rail: boolean }) {
  const maps = useMaps()
  const counts = useAppStore(
    useShallow((s) => {
      const view = selectView(s)
      return maps.map((m) => view.statsByMap.get(m.id)?.files ?? 0)
    }),
  )
  const allCount = useAppStore((s) => selectView(s).files.reduce((n, f) => (f.missing ? n : n + 1), 0))
  const unlinkedCount = useAppStore((s) => selectView(s).unlinked.length)
  const newMap = () => shell().openDialog({ kind: 'newMap' })

  return (
    <nav
      aria-label="Workspace"
      className={cn('min-h-0 flex-1 scroll-thin overflow-y-auto pb-3', rail ? 'px-3' : 'px-3 pt-1')}
    >
      <ul className={cn('flex flex-col gap-0.5', rail && 'items-center')}>
        <li>
          <NavItem to="/" end icon={House} label="Home" rail={rail} />
        </li>
      </ul>

      <GroupLabel
        rail={rail}
        action={
          <WithTooltip label="Create new map" side="right">
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={newMap}
              aria-label="Create new map"
              className="size-7 text-mist-700"
            >
              <Plus aria-hidden="true" strokeWidth={1.75} />
            </Button>
          </WithTooltip>
        }
      >
        Your maps
      </GroupLabel>
      <ul className={cn('flex flex-col gap-0.5', rail && 'items-center')} aria-label="Your maps">
        {maps.map((map, i) => (
          <li key={map.id}>
            <NavItem
              to={`/map/${encodeURIComponent(map.id)}`}
              icon={iconByName(map.icon)}
              label={map.name}
              count={counts[i] ?? 0}
              countLabel={`${counts[i] ?? 0} files linked in this map`}
              starred={map.starred}
              rail={rail}
            />
          </li>
        ))}
        <li>
          {rail ? (
            <WithTooltip label="New map" side="right">
              <button
                type="button"
                onClick={newMap}
                aria-label="New map"
                className="flex size-10 cursor-pointer items-center justify-center rounded-md text-mist-600 transition-colors hover:bg-mist-200 hover:text-ink"
              >
                <Plus className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </WithTooltip>
          ) : (
            <button
              type="button"
              onClick={newMap}
              className="flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-sm text-ink-muted transition-colors hover:bg-mist-200 hover:text-ink"
            >
              <Plus className="size-[18px] shrink-0 text-mist-600" strokeWidth={1.75} aria-hidden="true" />
              New map
            </button>
          )}
        </li>
      </ul>

      <GroupLabel rail={rail}>Library</GroupLabel>
      <ul className={cn('flex flex-col gap-0.5', rail && 'items-center')} aria-label="Library">
        <li>
          <NavItem
            to="/library/all"
            icon={Files}
            label="All files"
            count={allCount}
            countLabel="Files in this workspace"
            rail={rail}
          />
        </li>
        <li>
          <NavItem to="/library/recent" icon={Clock3} label="Recent" rail={rail} />
        </li>
        <li>
          <NavItem
            to="/library/unlinked"
            icon={Unlink}
            label="Unlinked files"
            count={unlinkedCount}
            countLabel="Files waiting for a concept"
            rail={rail}
          />
        </li>
      </ul>
    </nav>
  )
}

/* ── footer: Demo mode, light / dark, profile ── */
function SidebarFooter({ rail }: { rail: boolean }) {
  const demo = useAppStore((s) => s.prefs.demoMode)
  const navigate = useNavigate()
  const DemoIcon = demo ? ShieldCheck : Shield
  if (rail) {
    return (
      <div className="flex shrink-0 flex-col items-center gap-1 border-t border-line py-3">
        <WithTooltip label={demo ? 'Demo mode is on' : 'Demo mode is off'} side="right">
          <button
            type="button"
            onClick={() => navigate('/settings/demo')}
            aria-label={demo ? 'Demo mode is on · settings' : 'Demo mode is off · settings'}
            className={cn(
              'inline-flex size-10 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-mist-200',
              demo ? 'text-blue-600' : 'text-mist-600',
            )}
          >
            <DemoIcon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </WithTooltip>
        <ThemeButton />
        <ProfileMenu rail />
      </div>
    )
  }
  return (
    <div className="flex shrink-0 flex-col gap-2 border-t border-line p-3">
      {/* The privacy area's card: its switch asks for the passcode before Demo mode turns off (plan 50 §1). */}
      <PrivacyCard />
      <ThemeSwitch />
      <ProfileMenu rail={false} />
    </div>
  )
}

/* Light / dark in one click. The switch shows the theme on screen, so with "Match system" it starts from the OS
 * setting and the first click makes the choice explicit; Settings › Appearance offers "Match system" again. */
const THEME_COPY = SETTINGS_COPY.appearance
const setDark = (dark: boolean) => useAppStore.getState().setPrefs({ theme: dark ? 'dark' : 'light' })

function ThemeSwitch() {
  const dark = useResolvedTheme() === 'dark'
  return (
    // The whole row labels the switch: a click anywhere on it flips the theme.
    <label className="flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-sm text-ink transition-colors hover:bg-mist-200">
      <Moon
        className={cn('size-[18px] shrink-0', dark ? 'text-blue-600' : 'text-mist-600')}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="min-w-0 flex-1 truncate">{THEME_COPY.darkMode}</span>
      <Switch checked={dark} onCheckedChange={setDark} aria-label={THEME_COPY.darkMode} />
    </label>
  )
}

function ThemeButton() {
  const dark = useResolvedTheme() === 'dark'
  const label = dark ? THEME_COPY.toLight : THEME_COPY.toDark
  const Icon = dark ? Sun : Moon
  return (
    <WithTooltip label={label} side="right">
      <button
        type="button"
        onClick={() => setDark(!dark)}
        aria-label={label}
        className="inline-flex size-10 cursor-pointer items-center justify-center rounded-md text-mist-600 transition-colors hover:bg-mist-200 hover:text-ink"
      >
        <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </WithTooltip>
  )
}

function ProfileMenu({ rail }: { rail: boolean }) {
  const navigate = useNavigate()
  const view = useView()
  const identity = identityOf(view)
  const source = useAppStore((s) => s.source)
  const readOnly = useAppStore((s) => s.readOnly)
  const lockAvailable = useLockAvailable()
  const subtitle = source.kind === 'folder' ? `${source.name} · this computer only` : source.name

  const trigger = rail ? (
    <button
      type="button"
      aria-label={`${identity.name} · workspace menu`}
      className="inline-flex size-10 cursor-pointer items-center justify-center rounded-md transition-colors hover:bg-mist-200 data-[state=open]:bg-mist-200"
    >
      <Avatar name={identity.name} />
    </button>
  ) : (
    <button
      type="button"
      aria-label={`${identity.name}, ${subtitle} · workspace menu`}
      className="flex h-12 w-full cursor-pointer items-center gap-2.5 rounded-md px-2 text-left transition-colors hover:bg-mist-200 data-[state=open]:bg-mist-200"
    >
      <Avatar name={identity.name} />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-bold text-ink">{identity.name}</span>
        <span className="truncate text-xs text-ink-muted">{subtitle}</span>
      </span>
      <ChevronsUpDown className="size-4 shrink-0 text-mist-600" strokeWidth={1.75} aria-hidden="true" />
    </button>
  )

  return (
    <DropdownMenu>
      {rail ? (
        <WithTooltip label={identity.name} side="right">
          <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        </WithTooltip>
      ) : (
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      )}
      <DropdownMenuContent side={rail ? 'right' : 'top'} align={rail ? 'end' : 'start'} className="w-60">
        <DropdownMenuLabel className="flex flex-col gap-0.5 px-2 py-1.5">
          <span className="truncate text-sm font-bold text-ink">{identity.name}</span>
          <span className="truncate text-xs font-normal text-ink-muted">{subtitle}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate(SETTINGS_HOME)} keys="mod+,">
          <Settings strokeWidth={1.75} aria-hidden="true" />
          Settings
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/settings/demo')}>
          <ShieldCheck strokeWidth={1.75} aria-hidden="true" />
          Privacy &amp; Demo mode
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={readOnly} onSelect={() => shell().openDialog({ kind: 'openFolder' })}>
          <FolderOpen strokeWidth={1.75} aria-hidden="true" />
          Open a folder…
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={readOnly || source.id === 'sample'}
          onSelect={() => {
            navigate('/')
            void workspace.openSample('sample').catch(() => {
              useAppStore.getState().pushToast({ kind: 'error', message: SETTINGS_COPY.workspace.openFailed })
            })
          }}
        >
          <Files strokeWidth={1.75} aria-hidden="true" />
          Use the sample workspace
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => lockNow()} keys={lockAvailable ? LOCK_SHORTCUT : undefined}>
          <LockKeyhole strokeWidth={1.75} aria-hidden="true" />
          {lockAvailable ? 'Lock now' : 'Set a passcode…'}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => shell().openDialog({ kind: 'help' })} keys="?">
          <CircleHelp strokeWidth={1.75} aria-hidden="true" />
          Help guide
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/* ── resize handle ── */
function ResizeHandle({
  width,
  onPreview,
  onCommit,
}: {
  width: number
  onPreview(w: number): void
  onCommit(w: number): void
}) {
  const drag = React.useRef<{ startX: number; startW: number; w: number } | null>(null)
  const [dragging, setDragging] = React.useState(false)

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    drag.current = { startX: e.clientX, startW: width, w: width }
    setDragging(true)
  }
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    d.w = clampSidebar(d.startW + e.clientX - d.startX)
    onPreview(d.w)
  }
  const end = () => {
    const d = drag.current
    if (!d) return
    drag.current = null
    setDragging(false)
    onCommit(d.w)
  }
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 32 : 8
    let next: number | null = null
    if (e.key === 'ArrowLeft') next = width - step
    else if (e.key === 'ArrowRight') next = width + step
    else if (e.key === 'Home') next = SIDEBAR_MIN
    else if (e.key === 'End') next = SIDEBAR_MAX
    else if (e.key === 'Enter') next = SIDEBAR_DEFAULT
    if (next === null) return
    e.preventDefault()
    onCommit(clampSidebar(next))
  }

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-label="Resize sidebar"
      aria-valuemin={SIDEBAR_MIN}
      aria-valuemax={SIDEBAR_MAX}
      aria-valuenow={width}
      title="Drag to resize · double-click to reset"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={() => onCommit(SIDEBAR_DEFAULT)}
      onKeyDown={onKeyDown}
      data-dragging={dragging || undefined}
      className="group/resize absolute inset-y-0 -right-[3px] z-(--z-sticky) w-1.5 cursor-col-resize touch-none outline-none"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-transparent transition-colors group-hover/resize:bg-blue-300 group-focus-visible/resize:bg-action group-data-dragging/resize:bg-blue-500"
      />
    </div>
  )
}
