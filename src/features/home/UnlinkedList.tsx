import { memo, useCallback, useMemo, useState } from 'react'
import { Ellipsis, ExternalLink, EyeOff, Link2, Waypoints } from 'lucide-react'
import { motion } from 'motion/react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { Chip } from '@/components/ui/chip'
import { Count } from '@/components/ui/count'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { EmptyState, emptyFromCopy } from '@/components/ui/empty-state'
import { FileRow } from '@/components/ui/file-row'
import { Skeleton } from '@/components/ui/skeleton'
import { WithTooltip } from '@/components/ui/tooltip'
import { openShellDialog } from '@/features/home/shell'
import { ConceptPicker } from '@/features/linking'
import { useSuggestion } from '@/features/search'
import { EMPTY, plural } from '@/lib/copy'
import { formatBytes, kindLabel } from '@/lib/format'
import { splitPath } from '@/lib/model/paths'
import type { FileEntry, Id } from '@/lib/model/types'
import { listItem } from '@/lib/motion'
import { workspace } from '@/lib/persist'
import { markFiles } from '@/lib/privacy'
import { actions, useUnlinkedFiles, useView } from '@/lib/store/hooks'

/** Rows Home shows; the rest are one click away in Library › Unlinked files. */
export const HOME_UNLINKED_LIMIT = 4

export interface UnlinkedListProps {
  /** Play the list entrance (first visit to Home in this session only). */
  animate?: boolean
}

/**
 * "Waiting for a connection" (plan 60 §6.1, R10): the newest unlinked files, each with the concept the search area
 * suggests from the file's own text. "Link" opens the relationship popover anchored to the button with the suggestion
 * preselected (R7: the label is always chosen, unlike the prototype's silent link).
 */
export function UnlinkedList({ animate = false }: UnlinkedListProps) {
  const unlinked = useUnlinkedFiles()
  const newest = useMemo(
    () => [...unlinked].sort((a, b) => b.modified - a.modified).slice(0, HOME_UNLINKED_LIMIT),
    [unlinked],
  )
  const [choosing, setChoosing] = useState<{ file: FileEntry; preferred: Id[] } | null>(null)
  const onChoose = useCallback((file: FileEntry, preferred: Id[]) => setChoosing({ file, preferred }), [])

  return (
    <section aria-labelledby="home-unlinked" className="min-w-0">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id="home-unlinked" className="flex items-center gap-2.5 font-display text-2xl text-ink">
            Waiting for a connection
            <Count value={unlinked.length} label={plural(unlinked.length, 'unlinked file')} />
          </h2>
          <p className="mt-1 text-sm text-ink-muted">Give these files a home in your knowledge.</p>
        </div>
        {unlinked.length > 0 && (
          <Button asChild variant="link" className="mb-0.5 shrink-0">
            <Link to="/library/unlinked">View all</Link>
          </Button>
        )}
      </div>

      <div className="mt-4 overflow-hidden rounded-lg border border-line bg-surface shadow-xs">
        {newest.length === 0 ? (
          <EmptyState
            {...emptyFromCopy(EMPTY.allConnected)}
            action={
              <Button variant="secondary" size="sm" onClick={() => openShellDialog({ kind: 'addFiles' })}>
                {EMPTY.allConnected.action}
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {newest.map((file, i) => (
              <motion.li key={file.path} {...(animate ? listItem(i) : {})} className="px-2 py-1">
                <UnlinkedRow file={file} onChoose={onChoose} />
              </motion.li>
            ))}
          </ul>
        )}
      </div>

      {/* The linking area's picker: suggested concepts first, then the relationship popover (centred), D26 focus. */}
      <ConceptPicker
        open={choosing !== null}
        onOpenChange={(open) => !open && setChoosing(null)}
        paths={choosing ? [choosing.file.path] : []}
        preferred={choosing?.preferred}
      />
    </section>
  )
}

interface UnlinkedRowProps {
  file: FileEntry
  onChoose(file: FileEntry, preferred: Id[]): void
}

const UnlinkedRow = memo(function UnlinkedRow({ file, onChoose }: UnlinkedRowProps) {
  const navigate = useNavigate()
  const view = useView()
  const { status, suggestion } = useSuggestion(file.path)
  const top = status === 'ready' && suggestion?.top && suggestion.strength !== 'none' ? suggestion.top : null
  const concept = top ? view.conceptById.get(top.conceptId) : undefined
  const mapName = concept ? (view.mapById.get(concept.mapId)?.name ?? '') : ''
  const preferred = suggestion?.candidates.map((c) => c.conceptId) ?? []
  const folder = splitPath(file.path).dir
  const meta = [kindLabel(file.kind), formatBytes(file.size), folder].filter(Boolean).join(' · ')

  const link = (anchorEl: HTMLElement) => {
    if (!concept) return onChoose(file, preferred)
    const r = anchorEl.getBoundingClientRect()
    actions().proposeLink([{ status: 'inside', path: file.path }], concept.id, {
      x: r.left + r.width / 2,
      y: r.bottom,
    })
  }

  return (
    <FileRow
      file={file}
      meta={meta}
      title={`Open ${file.name}`}
      aria-label={`Open ${file.name}`}
      onClick={() => {
        actions().recordOpened(file.path)
        navigate(`/library/unlinked?file=${encodeURIComponent(file.path)}`)
      }}
      trailing={
        <>
          <span className="flex min-w-0 items-center gap-2">
            {status === 'pending' ? (
              <Skeleton className="h-7 w-24 rounded-sm" aria-hidden="true" />
            ) : concept && suggestion ? (
              <>
                {/* The suggestion chip says "suggested" by itself; only a weaker match carries a visible word. */}
                {suggestion.strength === 'strong' ? (
                  <span className="sr-only">Suggested:</span>
                ) : (
                  <span className="text-xs text-ink-muted">Maybe</span>
                )}
                <Chip
                  tone="suggestion"
                  icon={suggestion.strength === 'strong' ? undefined : Waypoints}
                  className="max-w-56"
                  title={`${concept.name} · ${mapName} · suggested from the file’s text`}
                >
                  {concept.name}
                </Chip>
                <span className="sr-only">{`${mapName} · suggested from the file’s text`}</span>
              </>
            ) : file.locked ? (
              <span className="text-xs text-ink-muted">Locked: no suggestion</span>
            ) : (
              <span className="text-xs text-ink-muted">No clear match</span>
            )}
          </span>
          <Button
            variant="secondary"
            size="sm"
            aria-label={concept ? `Link ${file.name} to ${concept.name}` : `Link ${file.name} to a concept`}
            onClick={(e) => link(e.currentTarget)}
          >
            <Link2 aria-hidden="true" strokeWidth={1.75} />
            Link
          </Button>
          <DropdownMenu modal={false}>
            <WithTooltip label="More actions">
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label={`More actions for ${file.name}`}>
                  <Ellipsis aria-hidden="true" strokeWidth={1.75} />
                </Button>
              </DropdownMenuTrigger>
            </WithTooltip>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onChoose(file, preferred)}>
                <Waypoints aria-hidden="true" strokeWidth={1.75} />
                Choose concept…
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={file.missing || file.blurPreview || file.locked}
                onSelect={() => void workspace.openFile(file.path).catch(() => undefined)}
              >
                <ExternalLink aria-hidden="true" strokeWidth={1.75} />
                Open
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => markFiles([file.path], 'private', true)}>
                <EyeOff aria-hidden="true" strokeWidth={1.75} />
                Mark as private
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    />
  )
})
