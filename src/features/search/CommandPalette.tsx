// src/features/search/CommandPalette.tsx — the ⌘K palette (plan 60 §6.5, PLAN D2). One combobox, one listbox: the
// "Search all files" row, matching concepts, matching files (with the passage that matched) and the app's commands,
// including Demo mode and Lock now (plan 50 §8). Results come from useQuickFind, so they match the Library exactly.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  Clock3,
  CornerDownLeft,
  Eye,
  EyeOff,
  Files,
  FolderOpen,
  House,
  Info,
  LockKeyhole,
  Moon,
  Network,
  Plus,
  Search,
  SearchX,
  Settings,
  Sun,
  Unlink,
  Waypoints,
  type LucideIcon,
} from 'lucide-react'
import { useNavigate } from 'react-router'
import { shell, useShellStore } from '@/app/shellStore'
import { useReturnFocus } from '@/app/useReturnFocus'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { FileIcon } from '@/components/ui/file-icon'
import { Kbd } from '@/components/ui/kbd'
import { EMPTY, SEARCH } from '@/lib/copy'
import { kindLabel } from '@/lib/format'
import { splitPath } from '@/lib/model/paths'
import type { FileEntry } from '@/lib/model/types'
import { leaveDemo, leaveDemoNeedsPasscode, setDemo } from '@/lib/privacy'
import { fileHref, markSearchInput, useQuickFind, useSearchStatus, type QuickFindItem } from '@/lib/search'
import { fold } from '@/lib/search/tokenize'
import { useAppStore } from '@/lib/store'
import { actions, useRecentFiles, useView } from '@/lib/store/hooks'
import { useResolvedTheme } from '@/lib/theme'
import { cn } from '@/lib/utils'
import { lockNow, useLockAvailable } from '@/features/privacy'
import { SETTINGS_COPY } from '@/features/privacy/copy'
import { FilterChips } from '@/features/search/FilterChips'
import { Highlight } from '@/features/search/Highlight'
import { ResultSnippet } from '@/features/search/ResultSnippet'

export const PALETTE_CONCEPTS = 5
export const PALETTE_FILES = 8
const RECENT_WHEN_EMPTY = 5

export type PaletteCommand = 'newMap' | 'help' | 'openFolder'

export interface CommandPaletteProps {
  /** Controlled open state. Default: the shell store's `paletteOpen` (AppShell mounts `<CommandPalette />`). */
  open?: boolean
  onOpenChange?(open: boolean): void
  /** Commands that open a shell dialog. Default: `useShellStore.openDialog`. */
  onCommand?(command: PaletteCommand): void
}

interface Option {
  id: string
  group: 'search' | 'concepts' | 'files' | 'recent' | 'actions'
  label: string
  sublabel?: string
  icon?: LucideIcon
  item?: QuickFindItem
  entry?: FileEntry
  run(): void
}
interface ActionDef {
  id: string
  label: string
  icon: LucideIcon
  words: string
  run(): void
}

const GROUP_LABEL: Record<Option['group'], string> = {
  search: 'Search',
  concepts: 'Concepts',
  files: 'Files',
  recent: 'Recent files',
  actions: 'Actions',
}

/** Every word typed is the start of a word of the label or its keywords. */
function matchesAction(q: string, a: Pick<ActionDef, 'label' | 'words'>): boolean {
  const words = fold(`${a.label} ${a.words}`).split(/[^\p{L}\p{N}]+/u)
  return fold(q)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => words.some((x) => x.startsWith(w)))
}

export function CommandPalette({ open: openProp, onOpenChange, onCommand }: CommandPaletteProps = {}) {
  const shellOpen = useShellStore((s) => s.paletteOpen)
  const open = openProp ?? shellOpen
  const setOpen = (next: boolean) => {
    if (onOpenChange) onOpenChange(next)
    else shell().setPaletteOpen(next)
  }
  const returnFocus = useReturnFocus(open)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent
        showCloseButton={false}
        className="top-[14vh] flex max-h-[min(520px,70vh)] w-[min(640px,calc(100%-32px))] max-w-none translate-y-0 flex-col gap-0 overflow-hidden p-0"
        onCloseAutoFocus={returnFocus}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          ;(e.currentTarget as HTMLElement).querySelector<HTMLInputElement>('[role="combobox"]')?.focus()
        }}
      >
        <DialogTitle className="sr-only">{SEARCH.label}</DialogTitle>
        <DialogDescription className="sr-only">
          Type to find concepts and files. Use the arrow keys to move and Enter to open.
        </DialogDescription>
        {open && <PaletteBody close={() => setOpen(false)} onCommand={onCommand} />}
      </DialogContent>
    </Dialog>
  )
}

function PaletteBody({ close, onCommand }: { close(): void; onCommand?(c: PaletteCommand): void }) {
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const listId = useId()
  const listRef = useRef<HTMLDivElement>(null)
  const { items, results } = useQuickFind(q, { concepts: PALETTE_CONCEPTS, files: PALETTE_FILES })
  const recent = useRecentFiles(RECENT_WHEN_EMPTY)
  const view = useView()
  const status = useSearchStatus()
  const demo = useAppStore((s) => s.prefs.demoMode)
  const lockAvailable = useLockAvailable()
  const dark = useResolvedTheme() === 'dark'
  const text = q.trim()

  // A new query starts at the top again ("Search all files" is the default row).
  const changeQuery = (next: string) => {
    markSearchInput(next)
    setQ(next)
    setActive(0)
  }
  const go = (to: string) => {
    close()
    navigate(to)
  }
  const command = (c: PaletteCommand) => {
    close()
    if (onCommand) onCommand(c)
    else shell().openDialog({ kind: c })
  }
  const openEntry = (entry: FileEntry, href: string) => {
    actions().recordOpened(entry.path)
    go(href)
  }

  const actionDefs = useMemo<ActionDef[]>(() => {
    const list: ActionDef[] = [
      { id: 'home', label: 'Go to Home', icon: House, words: 'start dashboard', run: () => go('/') },
      { id: 'all', label: 'All files', icon: Files, words: 'library browse', run: () => go('/library/all') },
      {
        id: 'recent',
        label: 'Recent',
        icon: Clock3,
        words: 'opened history library',
        run: () => go('/library/recent'),
      },
      {
        id: 'unlinked',
        label: 'Unlinked files',
        icon: Unlink,
        words: 'inbox not linked waiting connection library',
        run: () => go('/library/unlinked'),
      },
      { id: 'newMap', label: 'New map', icon: Plus, words: 'create course', run: () => command('newMap') },
      {
        id: 'openFolder',
        label: 'Open a folder',
        icon: FolderOpen,
        words: 'workspace course choose',
        run: () => command('openFolder'),
      },
      demo
        ? {
            id: 'demoOff',
            label: 'Turn Demo mode off',
            icon: Eye,
            words: 'privacy presentation show private leave',
            run: () => {
              if (leaveDemoNeedsPasscode()) return go('/settings/demo')
              close()
              void leaveDemo()
            },
          }
        : {
            id: 'demoOn',
            label: 'Turn Demo mode on',
            icon: EyeOff,
            words: 'privacy presentation hide private screen share',
            run: () => {
              close()
              setDemo(true)
            },
          },
    ]
    if (lockAvailable)
      list.push({
        id: 'lock',
        label: 'Lock now',
        icon: LockKeyhole,
        words: 'passcode privacy screen',
        run: () => {
          close()
          lockNow()
        },
      })
    list.push(
      {
        id: 'theme',
        label: dark ? SETTINGS_COPY.appearance.toLight : SETTINGS_COPY.appearance.toDark,
        icon: dark ? Sun : Moon,
        words: 'theme appearance dark light night colour color',
        run: () => {
          close()
          useAppStore.getState().setPrefs({ theme: dark ? 'light' : 'dark' })
        },
      },
      {
        id: 'settings',
        label: 'Open settings',
        icon: Settings,
        words: 'preferences options',
        run: () => go('/settings'),
      },
      {
        id: 'help',
        label: 'Open the help guide',
        icon: Info,
        words: 'shortcuts keyboard tour',
        run: () => command('help'),
      },
    )
    return list
    // the run closures only call stable helpers (navigate, close)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, lockAvailable, dark])

  const found = useMemo(() => items.filter((i) => i.kind !== 'all'), [items])
  const options = useMemo<Option[]>(() => {
    const out: Option[] = []
    if (text) {
      // Always the first row while there is text (60 §6.5): Enter goes to the full results page.
      out.push({
        id: 'search-all',
        group: 'search',
        label: `Search all files for “${text}”`,
        icon: Search,
        run: () => go(`/library/all?q=${encodeURIComponent(text)}`),
      })
      for (const item of found) {
        if (item.kind === 'concept')
          out.push({
            id: item.id,
            group: 'concepts',
            label: item.label,
            sublabel: item.sublabel,
            item,
            run: () => go(item.href),
          })
        else if (item.entry) {
          const entry = item.entry
          out.push({
            id: item.id,
            group: 'files',
            label: item.label,
            sublabel: item.sublabel,
            item,
            entry,
            run: () => openEntry(entry, item.href),
          })
        }
      }
    } else {
      for (const entry of recent)
        out.push({
          id: `recent:${entry.path}`,
          group: 'recent',
          label: entry.name,
          sublabel: `${kindLabel(entry.kind)} · ${splitPath(entry.path).dir || 'Top folder'}`,
          entry,
          run: () => openEntry(entry, fileHref(entry, view)),
        })
    }
    for (const a of actionDefs)
      if (!text || matchesAction(text, a))
        out.push({ id: `action:${a.id}`, group: 'actions', label: a.label, icon: a.icon, run: a.run })
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, found, recent, actionDefs, view])

  const current = Math.min(active, options.length - 1)
  const activeOption = options[current]
  const optionId = (i: number) => `${listId}-o${i}`

  useEffect(() => {
    if (current < 0) return
    listRef.current
      ?.querySelector(`#${CSS.escape(optionId(current))}`)
      ?.scrollIntoView?.({ block: 'nearest' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current])

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const n = options.length
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      if (text) go(`/library/all?q=${encodeURIComponent(text)}`)
      return
    }
    if (!n) return
    const step: Record<string, () => number> = {
      ArrowDown: () => (current + 1) % n,
      ArrowUp: () => (current - 1 + n) % n,
      Home: () => 0,
      End: () => n - 1,
    }
    if (step[e.key]) {
      e.preventDefault()
      setActive(step[e.key]!())
    } else if (e.key === 'Enter') {
      e.preventDefault()
      activeOption?.run()
    }
  }

  const indexing = status.phase === 'indexing' && status.total > 0
  const conceptCount = found.filter((i) => i.kind === 'concept').length
  const actionCount = options.filter((o) => o.group === 'actions').length
  // Footer total: every concept and action listed, plus every file that matches (the list shows the first 8).
  const resultCount = conceptCount + results.total + actionCount
  // Nothing at all matches: the full empty state. Only commands match: one quiet line, never "clear a query that
  // worked". Both sit outside the listbox, which holds options only; the search row stays.
  const noResults = text !== '' && found.length === 0 && actionCount === 0
  const onlyActions = text !== '' && found.length === 0 && actionCount > 0

  // Groups in order, each option keeping its flat index for aria-activedescendant.
  const groups: Array<{ key: Option['group']; rows: Array<{ o: Option; i: number }> }> = []
  options.forEach((o, i) => {
    const last = groups[groups.length - 1]
    if (last?.key === o.group) last.rows.push({ o, i })
    else groups.push({ key: o.group, rows: [{ o, i }] })
  })

  return (
    <>
      <div className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-4">
        <Search className="size-[18px] shrink-0 text-mist-700" strokeWidth={1.75} aria-hidden="true" />
        <input
          role="combobox"
          aria-label={SEARCH.label}
          aria-expanded={options.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={activeOption ? optionId(current) : undefined}
          value={q}
          onChange={(e) => changeQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder={SEARCH.placeholder}
          autoComplete="off"
          spellCheck={false}
          className="h-full min-w-0 flex-1 bg-transparent text-lg text-ink outline-none placeholder:text-ink-muted"
        />
        <Kbd keys="esc" aria-hidden="true" className="shrink-0" />
      </div>
      {results.chips.length > 0 && (
        <FilterChips
          query={q}
          onQueryChange={changeQuery}
          chips={results.chips}
          className="border-b border-line px-4 py-2"
        />
      )}

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2">
        <div id={listId} role="listbox" aria-label="Results">
          {groups.map((g) => (
            <div key={g.key} role="group" aria-labelledby={`${listId}-${g.key}`}>
              <div id={`${listId}-${g.key}`} className="px-3 pt-3 pb-1 text-xs font-bold text-ink-muted">
                {GROUP_LABEL[g.key]}
              </div>
              {g.rows.map(({ o, i }) => (
                <OptionRow
                  key={o.id}
                  id={optionId(i)}
                  option={o}
                  active={i === current}
                  onHover={() => setActive(i)}
                />
              ))}
            </div>
          ))}
        </div>
        {onlyActions && (
          <p className="px-3 pt-2 text-xs text-ink-muted" role="status">
            No concepts or files match “{text}”.
          </p>
        )}
        {noResults && (
          <div className="flex flex-col items-center gap-3 px-6 py-8 text-center" role="status">
            <SearchX className="size-6 text-mist-700" strokeWidth={1.75} aria-hidden="true" />
            <p className="text-sm text-ink-muted">{EMPTY.quickFind.body}</p>
            <Button variant="secondary" size="sm" onClick={() => changeQuery('')}>
              Clear search
            </Button>
          </div>
        )}
      </div>

      <div className="flex h-10 shrink-0 items-center gap-3 border-t border-line bg-muted px-4 text-xs text-ink-muted">
        {indexing ? (
          <span className="min-w-0 truncate" aria-live="polite">
            Reading {status.done} of {status.total} files — results improve as text is indexed
          </span>
        ) : (
          <span className="flex min-w-0 items-center gap-3 truncate">
            <span className="inline-flex items-center gap-1">
              <Kbd keys="up" aria-hidden="true" />
              <Kbd keys="down" aria-hidden="true" /> to navigate
            </span>
            <span className="inline-flex items-center gap-1">
              <CornerDownLeft className="size-3.5" strokeWidth={1.75} aria-hidden="true" /> to open
            </span>
            <span className="hidden sm:inline">esc to close</span>
          </span>
        )}
        {text && (
          <span className="ml-auto shrink-0 tabular-nums" aria-live="polite">
            {resultCount === 1 ? '1 result' : `${resultCount} results`}
          </span>
        )}
      </div>
    </>
  )
}

function OptionRow({
  id,
  option: o,
  active,
  onHover,
}: {
  id: string
  option: Option
  active: boolean
  onHover(): void
}) {
  let lead: ReactNode
  let body: ReactNode
  if (o.group === 'concepts') {
    lead = (
      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-blue-100 text-blue-700">
        <Waypoints className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </span>
    )
    body = (
      <>
        <Highlight
          text={o.label}
          ranges={o.item?.ranges ?? []}
          className="truncate text-sm font-bold text-ink"
        />
        <span className="truncate text-xs text-ink-muted">{o.sublabel}</span>
      </>
    )
  } else if (o.entry) {
    lead = <FileIcon kind={o.entry.kind} size={28} missing={o.entry.missing} />
    body = (
      <>
        <span className="flex min-w-0 items-baseline gap-2">
          <Highlight
            text={o.label}
            ranges={o.item?.ranges ?? []}
            className="min-w-0 truncate text-sm font-bold text-ink"
          />
          <span className="shrink-0 text-xs text-ink-muted">{o.sublabel}</span>
        </span>
        {o.item && o.item.terms.length > 0 && (
          <ResultSnippet hit={{ entry: o.entry, terms: o.item.terms }} maxChars={120} />
        )}
      </>
    )
  } else {
    const Icon = o.icon ?? Network
    lead = (
      <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-mist-700">
        <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
      </span>
    )
    body = <span className="truncate text-sm text-ink">{o.label}</span>
  }
  const tall = o.group === 'files' || o.group === 'recent'
  return (
    <div
      id={id}
      role="option"
      aria-selected={active}
      data-active={active || undefined}
      onMouseMove={onHover}
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => o.run()}
      className={cn(
        'flex cursor-pointer items-center gap-3 rounded-md px-3',
        tall ? 'min-h-14 py-2' : 'h-11',
        active ? 'bg-accent' : 'hover:bg-mist-100',
      )}
    >
      {lead}
      <span className="flex min-w-0 flex-1 flex-col">{body}</span>
      {active && (
        <CornerDownLeft className="size-4 shrink-0 text-mist-700" strokeWidth={1.75} aria-hidden="true" />
      )}
    </div>
  )
}
