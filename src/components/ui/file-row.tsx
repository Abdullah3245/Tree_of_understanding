import * as React from 'react'
import { ArrowUpRight, NotebookPen } from 'lucide-react'
import { FileIcon } from '@/components/ui/file-icon'
import { plural } from '@/lib/copy'
import { formatBytes, kindLabel } from '@/lib/format'
import { setDragPaths } from '@/lib/fs/drop'
import type { FileEntry, FilePath } from '@/lib/model/types'
import { cn } from '@/lib/utils'

// Plan 60 §4: one file as a full-width button. Draggable when `dragPaths` is set (payload application/x-tou-files,
// read by the map, Folders and the relationship flow). States: hover, selected (bg-accent), new (badge + ring),
// dragging (source dims), disabled. In Demo mode a personal note shows a NotebookPen marker.
export interface FileRowProps extends React.ComponentPropsWithoutRef<'button'> {
  file: FileEntry
  /** Second line. Default "{KIND} · {size} · {n} concepts". */
  meta?: React.ReactNode
  selected?: boolean
  isNew?: boolean
  /** Paths carried by a drag that starts on this row (usually [file.path]). No drag when absent. */
  dragPaths?: FilePath[]
  trailing?: React.ReactNode
  density?: 'panel' | 'table'
}

export function defaultFileMeta(file: Pick<FileEntry, 'kind' | 'size' | 'conceptIds'>): string {
  return `${kindLabel(file.kind)} · ${formatBytes(file.size)} · ${plural(file.conceptIds.length, 'concept')}`
}

export const FileRow = React.forwardRef<HTMLButtonElement, FileRowProps>(function FileRow(
  {
    file,
    meta,
    selected = false,
    isNew = false,
    dragPaths,
    trailing,
    density = 'panel',
    className,
    title,
    onDragStart,
    onDragEnd,
    type,
    disabled,
    ...props
  },
  ref,
) {
  const [dragging, setDragging] = React.useState(false)
  const draggable = !!dragPaths && dragPaths.length > 0 && !disabled
  const force = (props as { 'data-force'?: string })['data-force']

  // The row is a <div> so the trailing slot may hold its own buttons and menus; the main <button> stretches over the
  // whole row with an ::after layer (one click target, one drag source) and the trailing controls sit above it.
  return (
    <div
      data-slot="file-row"
      data-path={file.path}
      data-selected={selected || undefined}
      data-new={isNew || undefined}
      data-dragging={dragging || undefined}
      data-force={force}
      className={cn(
        'group/row relative flex w-full items-center gap-3 rounded-md px-2 transition-colors',
        density === 'panel' ? 'h-14' : 'h-12',
        selected ? 'bg-accent' : isNew ? 'bg-blue-50 ring-1 ring-blue-200' : 'hover:bg-mist-100',
        dragging && 'opacity-50',
        disabled && 'pointer-events-none opacity-45',
        className,
      )}
    >
      <FileIcon
        kind={file.kind}
        size={density === 'panel' ? 36 : 32}
        missing={file.missing}
        locked={file.locked}
      />
      <button
        ref={ref}
        type={type ?? 'button'}
        aria-current={selected ? 'true' : undefined}
        title={title ?? `Open ${file.name} · Drag onto a concept to link`}
        draggable={draggable || undefined}
        disabled={disabled}
        onDragStart={(e) => {
          if (draggable) {
            setDragPaths(e.nativeEvent, dragPaths)
            setDragging(true)
          }
          onDragStart?.(e)
        }}
        onDragEnd={(e) => {
          setDragging(false)
          onDragEnd?.(e)
        }}
        className={cn(
          'flex min-w-0 flex-1 cursor-pointer flex-col items-start text-left outline-none select-none',
          'after:absolute after:inset-0 after:rounded-md focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-focus',
          draggable && 'active:cursor-grabbing',
        )}
        {...props}
      >
        <span className="w-full truncate text-sm font-bold text-ink">{file.name}</span>
        <span className="w-full truncate text-xs text-ink-muted">{meta ?? defaultFileMeta(file)}</span>
      </button>
      {isNew && (
        <span
          className="shrink-0 animate-content-in rounded-sm bg-blue-600 px-1.5 py-0.5 text-xs leading-4 font-bold text-white"
          style={{ animationDelay: '120ms' }}
        >
          New
        </span>
      )}
      {file.blurPreview && (
        <NotebookPen
          className="size-4 shrink-0 text-mist-700"
          strokeWidth={1.75}
          aria-label="Personal note"
          role="img"
        />
      )}
      {trailing && <div className="relative flex shrink-0 items-center gap-2">{trailing}</div>}
      <ArrowUpRight
        className="pointer-events-none size-4 shrink-0 text-mist-700 opacity-0 transition-opacity group-hover/row:opacity-100 group-has-focus-visible/row:opacity-100"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </div>
  )
})
