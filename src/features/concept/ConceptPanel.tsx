// src/features/concept/ConceptPanel.tsx — the side panel of a selected concept (plan 10 §4.7): its files (draggable onto
// other concepts, R7; the list is also a drop zone), and the concepts it connects to with the relationship in words.
import { useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react'
import { ArrowDown, ArrowLeftRight, ArrowUp, Focus, Pencil, Plus, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState, emptyFromCopy } from '@/components/ui/empty-state'
import { FileRow } from '@/components/ui/file-row'
import { WithTooltip } from '@/components/ui/tooltip'
import { openEdgeEditor, startConnecting } from '@/features/map'
import { exitPoint, useLinkFx } from '@/features/linking/linkFx'
import { EMPTY, plural, TOAST } from '@/lib/copy'
import { formatBytes, kindLabel } from '@/lib/format'
import { acceptDrag, collectDrop, resolveDrop, type PendingFile } from '@/lib/fs/drop'
import { edgeSentence } from '@/lib/model/relations'
import type { ConceptEdge, FileEntry, Id } from '@/lib/model/types'
import { workspace } from '@/lib/persist'
import { useAppStore } from '@/lib/store'
import { useConceptFiles, useMapEdges, useView } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'
import { takeClosedFile, usePanelNav } from './nav'
import { PanelNote, SectionHeading, TypeLine } from './parts'
import { anchorBelow, pendingFromFiles, pickFiles } from './pickFiles'
import './concept.css'

export interface ConceptPanelProps {
  mapId: Id
  conceptId: Id
}

const SYMMETRIC = new Set(['related to', 'similar to'])

interface Neighbour {
  edge: ConceptEdge
  id: Id
  name: string
  direction: 'up' | 'down' | 'both'
}

export function ConceptPanel({ mapId, conceptId }: ConceptPanelProps) {
  const view = useView()
  const files = useConceptFiles(conceptId)
  const edges = useMapEdges(mapId)
  const lastLinked = useAppStore((s) => s.lastLinked)
  const readOnly = useAppStore((s) => s.readOnly)
  const { selectConcept, openFile } = usePanelNav()
  const [dropActive, setDropActive] = useState(false)
  const listRef = useRef<HTMLUListElement>(null)
  const ids = useId()

  const concept = view.conceptById.get(conceptId)
  const name = concept?.name ?? ''
  const nameOf = (id: Id) => view.conceptById.get(id)?.name ?? 'a concept'

  const neighbours = useMemo<Neighbour[]>(() => {
    const out: Neighbour[] = []
    for (const edge of edges) {
      if (edge.from !== conceptId && edge.to !== conceptId) continue
      const id = edge.from === conceptId ? edge.to : edge.from
      const other = view.conceptById.get(id)
      if (!other) continue
      out.push({
        edge,
        id,
        name: other.name,
        direction: SYMMETRIC.has(edge.label) ? 'both' : edge.to === conceptId ? 'up' : 'down',
      })
    }
    const order = { up: 0, both: 1, down: 2 }
    return out.sort((a, b) => order[a.direction] - order[b.direction] || a.name.localeCompare(b.name))
  }, [edges, conceptId, view])

  const fresh = lastLinked?.conceptId === conceptId ? lastLinked : null
  const isFresh = (path: string) => !!fresh?.paths.includes(path)

  // The link just landed here and nothing has focus (the popover closed itself): put focus on the new row (D26).
  useEffect(() => {
    if (!fresh) return
    const active = document.activeElement
    if (active && active !== document.body) return
    const path = fresh.paths[0]
    if (!path) return
    const row = listRef.current?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"] button`)
    row?.focus({ preventScroll: false })
  }, [fresh])

  // Back from a file: focus returns to that file's row, so the keyboard user is where they left off.
  useEffect(() => {
    const path = takeClosedFile()
    if (!path) return
    const active = document.activeElement
    if (active && active !== document.body) return
    listRef.current
      ?.querySelector<HTMLElement>(`[data-path="${CSS.escape(path)}"] button`)
      ?.focus({ preventScroll: false })
  }, [])

  if (!concept) return null

  const metaOf = (file: FileEntry) => {
    if (file.missing) return ['Not found', 'open it to relink or remove'].join(' · ')
    const parts = [kindLabel(file.kind), formatBytes(file.size)]
    if (file.conceptIds.length > 1) parts.push(plural(file.conceptIds.length, 'concept'))
    const label = file.links.find((l) => l.conceptId === conceptId)?.label
    if (label) parts.push(label)
    return parts.join(' · ')
  }

  const propose = (pending: PendingFile[], anchor: { x: number; y: number } | null) => {
    const state = useAppStore.getState()
    const linkedHere = (p: string) =>
      state.index.files[p]?.links.some((l) => l.conceptId === conceptId) ?? false
    const next = pending.filter((f) => f.status === 'outside' || !linkedHere(f.path))
    if (pending.length > 0 && next.length === 0) {
      useLinkFx.getState().setTrigger(null)
      useLinkFx.getState().setSource(null)
      state.pushToast({ kind: 'info', message: TOAST.alreadyLinked })
      return
    }
    if (next.length) state.proposeLink(next, conceptId, anchor)
  }

  const addFile = (button: HTMLElement) => {
    const picking = pickFiles() // synchronous inside the click
    const anchor = anchorBelow(button)
    useLinkFx.getState().setTrigger(button)
    useLinkFx.getState().setSource(exitPoint(button))
    void picking.then((picked) => {
      if (picked.length) propose(pendingFromFiles(picked), anchor)
      else useLinkFx.getState().setTrigger(null)
    })
  }

  const onDragOver = (e: DragEvent<HTMLElement>) => {
    if (readOnly || !acceptDrag(e.nativeEvent)) return
    if (!dropActive) setDropActive(true)
  }
  const onDragLeave = (e: DragEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropActive(false)
  }
  const onDrop = (e: DragEvent<HTMLElement>) => {
    setDropActive(false)
    if (readOnly) return
    const collected = collectDrop(e.nativeEvent) // synchronous: the DataTransfer empties after this handler
    const anchor = { x: Math.round(e.clientX), y: Math.round(e.clientY) }
    useLinkFx.getState().setTrigger(null)
    // A drop on the panel itself: the thread (plan 60 §3) starts at the drop point, not at an older drag origin.
    useLinkFx.getState().setSource(anchor)
    const scan = useAppStore.getState().scan.byPath
    if (collected.paths.length) {
      propose(
        collected.paths.filter((p) => scan.has(p)).map((path) => ({ status: 'inside' as const, path })),
        anchor,
      )
      return
    }
    void (async () => {
      let pending: PendingFile[]
      try {
        pending = (await resolveDrop(collected, workspace.provider(), scan)).files
      } catch {
        pending = collected.files.map((file) => ({ status: 'outside' as const, file }))
      }
      propose(pending, anchor)
    })()
  }

  const filesHeading = `${ids}-files`
  const linksHeading = `${ids}-links`

  return (
    <div className="flex flex-col gap-7 px-6 pt-6 pb-8" data-testid="concept-panel">
      <header className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <TypeLine dot>Concept</TypeLine>
          <WithTooltip label="Clear selection">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Clear selection"
              onClick={() => selectConcept(null)}
            >
              <X aria-hidden="true" />
            </Button>
          </WithTooltip>
        </div>
        <h2 className="font-display text-3xl leading-tight font-bold text-balance break-words text-ink">
          {name}
        </h2>
        <p className="max-w-[48ch] text-base text-ink-muted">
          {concept.description.trim() || `Explore the files and ideas connected to ${name}.`}
        </p>
      </header>

      <section
        aria-labelledby={filesHeading}
        onDragEnter={onDragOver}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        data-drop-active={dropActive || undefined}
        className={cn(
          '-mx-3 flex flex-col gap-2 rounded-xl px-3 py-2 transition-colors',
          dropActive && 'bg-blue-50 ring-2 ring-blue-300 ring-inset',
        )}
      >
        <SectionHeading
          id={filesHeading}
          title="Files"
          count={files.length}
          countLabel={plural(files.length, 'file')}
          action={
            files.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Add file to ${name}`}
                disabled={readOnly}
                onClick={(e) => addFile(e.currentTarget)}
              >
                <Upload aria-hidden="true" />
                Add file
              </Button>
            )
          }
        />
        {files.length === 0 ? (
          <EmptyState
            {...emptyFromCopy(EMPTY.conceptFiles)}
            className="rounded-lg border border-dashed border-mist-300"
            action={
              <Button
                variant="secondary"
                size="sm"
                disabled={readOnly}
                aria-label={`Add first file to ${name}`}
                onClick={(e) => addFile(e.currentTarget)}
              >
                <Upload aria-hidden="true" />
                {EMPTY.conceptFiles.action}
              </Button>
            }
          />
        ) : (
          <ul ref={listRef} className="-mx-2 flex flex-col" aria-labelledby={filesHeading}>
            {files.map((file) => {
              const isNew = isFresh(file.path)
              return (
                <li
                  key={isNew ? `${file.path}|${fresh?.at}` : file.path}
                  className={cn(isNew && 'tou-row-in')}
                >
                  <FileRow
                    file={file}
                    meta={metaOf(file)}
                    isNew={isNew}
                    dragPaths={[file.path]}
                    onClick={() => openFile(file.path)}
                    onDragStart={(e) => {
                      const row = e.currentTarget.closest('[data-slot="file-row"]') ?? e.currentTarget
                      useLinkFx.getState().setTrigger(null)
                      useLinkFx.getState().setSource(exitPoint(row))
                    }}
                    onDragEnd={(e) => {
                      // A cancelled drag must not leave its row as the origin of a later, unrelated link.
                      if (e.dataTransfer.dropEffect === 'none') useLinkFx.getState().setSource(null)
                    }}
                  />
                </li>
              )
            })}
          </ul>
        )}
        {dropActive && (
          <p className="text-center text-xs font-bold text-blue-700" aria-live="polite">
            Drop to link to {name}
          </p>
        )}
      </section>

      <section aria-labelledby={linksHeading} className="flex flex-col gap-2">
        <SectionHeading
          id={linksHeading}
          title="Connected concepts"
          count={neighbours.length}
          countLabel={plural(neighbours.length, 'connected concept')}
          action={
            <WithTooltip label="Create a connection">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Connect ${name} to another concept`}
                disabled={readOnly}
                onClick={() => startConnecting(conceptId)}
              >
                <Plus aria-hidden="true" />
              </Button>
            </WithTooltip>
          }
        />
        {neighbours.length === 0 ? (
          <p className="text-sm text-ink-muted">{EMPTY.conceptLinks.body}</p>
        ) : (
          <ul className="-mx-2 flex flex-col">
            {neighbours.map((n) => {
              const Icon =
                n.direction === 'up' ? ArrowUp : n.direction === 'down' ? ArrowDown : ArrowLeftRight
              const sentenceId = `${ids}-edge-${n.edge.id}`
              return (
                <li
                  key={n.edge.id}
                  className="group/link relative flex h-14 items-center gap-3 rounded-md px-2 transition-colors hover:bg-mist-100"
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-mist-100 text-mist-700 group-hover/link:bg-surface">
                    <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <button
                    type="button"
                    aria-label={`Focus ${n.name}`}
                    aria-describedby={sentenceId}
                    onClick={() => selectConcept(n.id)}
                    className="flex min-w-0 flex-1 cursor-pointer flex-col items-start text-left outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus"
                  >
                    <span className="w-full truncate text-sm font-bold text-ink">{n.name}</span>
                    <span id={sentenceId} className="w-full truncate text-xs text-ink-muted">
                      {edgeSentence(n.edge, nameOf)}
                    </span>
                  </button>
                  <WithTooltip label="Edit relationship">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="relative"
                      aria-label={`Edit relationship with ${n.name}`}
                      disabled={readOnly}
                      onClick={() => openEdgeEditor(n.edge.id)}
                    >
                      <Pencil aria-hidden="true" />
                    </Button>
                  </WithTooltip>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <PanelNote icon={Focus} title="A little less noise." className="mt-auto">
        <p>Nearby ideas stay in focus.</p>
        <Button variant="link" className="mt-1 text-xs" onClick={() => selectConcept(null)}>
          Show the whole map
        </Button>
      </PanelNote>
    </div>
  )
}
