// src/features/linking/ConceptPicker.tsx — "Choose a concept." (plan 10 §4.16 chooseConcept): every concept of every
// map, searchable, as a combobox + listbox (arrow keys, Enter). Used wherever there is no map to click: Library rows,
// the file panel inside Library / Folders, Home. Picking a concept opens the relationship popover for it (centred),
// so the label choice is never skipped.
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Check, Plus, Sparkles, Waypoints } from 'lucide-react'
import { iconByName } from '@/components/ui/icons'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { SearchField } from '@/components/ui/input'
import { plural } from '@/lib/copy'
import { splitPath } from '@/lib/model/paths'
import type { Concept, ConceptMap, FilePath, Id } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import { useView } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'
import { useLinkFx } from './linkFx'

export interface ConceptPickerProps {
  open: boolean
  onOpenChange(open: boolean): void
  /** The files to link (usually one). */
  paths: FilePath[]
  /** Default: open the relationship popover for (paths → concept), centred. */
  onPick?(conceptId: Id): void
  /** Concepts to list first, best first (plan 40 §7/§11: the file's suggestion candidates). */
  preferred?: readonly Id[]
}

const NO_PREFERRED: readonly Id[] = []
const SUGGESTED_GROUP = 'suggested'

interface Option {
  concept: Concept
  map: ConceptMap
  linked: boolean
  files: number
}

export function ConceptPicker({ open, onOpenChange, paths, onPick, preferred }: ConceptPickerProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open && <PickerBody paths={paths} onOpenChange={onOpenChange} onPick={onPick} preferred={preferred} />}
    </Dialog>
  )
}

function PickerBody({
  paths,
  onOpenChange,
  onPick,
  preferred = NO_PREFERRED,
}: Omit<ConceptPickerProps, 'open'>) {
  const view = useView()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listId = useId()
  // Read once, before the dialog moves focus into itself: the relationship popover returns focus here.
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement && document.activeElement !== document.body
      ? document.activeElement
      : null,
  )
  const listRef = useRef<HTMLDivElement>(null)
  // A default pick opens the relationship popover, which takes focus and returns it to the opener after confirm or
  // cancel. Otherwise (closed without a pick, or a caller's own onPick) focus goes back to the opener now, and the
  // trigger the caller registered is forgotten so no later link reuses it (D26).
  const onCloseAutoFocus = (e: Event) => {
    if (!onPick && useAppStore.getState().pendingLink) {
      e.preventDefault()
      return
    }
    useLinkFx.getState().setTrigger(null)
    if (opener?.isConnected) {
      e.preventDefault()
      opener.focus({ preventScroll: true })
    }
  }

  const firstName = paths[0] ? (view.fileByPath.get(paths[0])?.name ?? splitPath(paths[0]).name) : ''
  const linkedTo = useMemo(() => {
    const ids = new Set<Id>()
    for (const p of paths) for (const id of view.fileByPath.get(p)?.conceptIds ?? []) ids.add(id)
    return ids
  }, [paths, view])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matches = (c: Concept, map: ConceptMap) =>
      !q || c.name.toLowerCase().includes(q) || map.name.toLowerCase().includes(q)
    const toOption = (concept: Concept, map: ConceptMap): Option => ({
      concept,
      map,
      linked: paths.length > 0 && paths.every((p) => view.fileByPath.get(p)?.conceptIds.includes(concept.id)),
      files: view.fileCountByConcept.get(concept.id) ?? 0,
    })
    const out: Array<{ id: string; label: string; icon: string | null; options: Option[] }> = []
    // The suggestion's candidates come first, each listed once (not again under its map).
    const suggested: Option[] = []
    for (const id of preferred) {
      const concept = view.conceptById.get(id)
      const map = concept ? view.mapById.get(concept.mapId) : undefined
      if (concept && map && matches(concept, map) && !suggested.some((o) => o.concept.id === id))
        suggested.push(toOption(concept, map))
    }
    if (suggested.length)
      out.push({
        id: SUGGESTED_GROUP,
        label: 'Suggested from the file’s text',
        icon: null,
        options: suggested,
      })
    const skip = new Set(suggested.map((o) => o.concept.id))
    const mapsWithFile = new Set([...linkedTo].map((id) => view.conceptById.get(id)?.mapId))
    const maps = [...view.maps].sort(
      (a, b) => Number(mapsWithFile.has(b.id)) - Number(mapsWithFile.has(a.id)),
    )
    for (const map of maps) {
      const options = (view.conceptsByMap.get(map.id) ?? [])
        .filter((c) => !skip.has(c.id) && matches(c, map))
        .map((concept) => toOption(concept, map))
      if (options.length) out.push({ id: map.id, label: map.name, icon: map.icon, options })
    }
    return out
  }, [query, view, paths, linkedTo, preferred])
  const flat = useMemo(() => groups.flatMap((g) => g.options), [groups])
  const enabled = useMemo(() => flat.filter((o) => !o.linked), [flat])

  const current = enabled[Math.min(active, enabled.length - 1)]

  useEffect(() => {
    if (!current) return
    listRef.current
      ?.querySelector(`[data-option-id="${CSS.escape(current.concept.id)}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [current])

  const pick = (o: Option) => {
    if (o.linked) return
    if (opener) useLinkFx.getState().setTrigger(opener)
    onOpenChange(false)
    if (onPick) onPick(o.concept.id)
    else
      useAppStore.getState().proposeLink(
        paths.map((path) => ({ status: 'inside' as const, path })),
        o.concept.id,
        null,
      )
  }

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!enabled.length) return
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => (Math.min(i, enabled.length - 1) + step + enabled.length) % enabled.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (current) pick(current)
    } else if (e.key === 'Home' && e.ctrlKey) {
      setActive(0)
    }
  }

  const optionId = (id: Id) => `${listId}-${id}`

  return (
    <DialogContent size="md" className="gap-5" onCloseAutoFocus={onCloseAutoFocus}>
      <DialogHeader>
        <DialogTitle>Choose a concept.</DialogTitle>
        <DialogDescription>
          Link{' '}
          <strong className="font-bold text-ink">
            {paths.length > 1 ? plural(paths.length, 'file') : firstName}
          </strong>{' '}
          to an idea. Your original stays in one place.
        </DialogDescription>
      </DialogHeader>
      <SearchField
        value={query}
        onValueChange={(q) => {
          setQuery(q)
          setActive(0)
        }}
        aria-label="Find target concept"
        placeholder="Find a concept…"
        role="combobox"
        aria-expanded="true"
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={current ? optionId(current.concept.id) : undefined}
        onKeyDown={onKeyDown}
        autoFocus
      />
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Concepts"
        className="-mx-2 max-h-[min(380px,50dvh)] scroll-thin overflow-y-auto px-2"
      >
        {flat.length === 0 ? (
          <p className="py-8 text-center text-sm text-ink-muted">No concept matches your search.</p>
        ) : (
          groups.map((g) => {
            const GroupIcon = g.icon === null ? Sparkles : iconByName(g.icon)
            return (
              <div key={g.id} role="group" aria-label={g.label} className="pb-2">
                <div className="sticky top-0 z-1 flex items-center gap-2 bg-surface py-1.5 text-xs font-bold text-ink-muted">
                  <GroupIcon className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {g.label}
                </div>
                {g.options.map((o) => {
                  const isActive = current?.concept.id === o.concept.id
                  return (
                    <div
                      key={o.concept.id}
                      id={optionId(o.concept.id)}
                      data-option-id={o.concept.id}
                      role="option"
                      aria-selected={isActive}
                      aria-disabled={o.linked || undefined}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseMove={() => {
                        const i = enabled.indexOf(o)
                        if (i >= 0 && i !== active) setActive(i)
                      }}
                      onClick={() => pick(o)}
                      className={cn(
                        'flex h-12 items-center gap-3 rounded-md px-2 transition-colors',
                        o.linked ? 'cursor-default' : 'cursor-pointer',
                        isActive && 'bg-accent',
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-8 shrink-0 items-center justify-center rounded-md',
                          o.linked ? 'bg-mist-100 text-mist-600' : 'bg-blue-50 text-blue-600',
                        )}
                      >
                        <Waypoints className="size-4" strokeWidth={1.75} aria-hidden="true" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span
                          className={cn(
                            'truncate text-sm font-bold',
                            o.linked ? 'text-mist-700' : 'text-ink',
                          )}
                        >
                          {o.concept.name}
                        </span>
                        <span className="truncate text-xs text-ink-muted">
                          {o.linked ? 'Already linked' : plural(o.files, 'file')}
                        </span>
                      </span>
                      {o.linked ? (
                        <Check
                          className="size-4 shrink-0 text-mist-600"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      ) : (
                        <Plus
                          className={cn('size-4 shrink-0 text-blue-600', !isActive && 'opacity-60')}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      )}
                    </div>
                  )
                })}
              </div>
            )
          })
        )}
      </div>
    </DialogContent>
  )
}
