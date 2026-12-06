import * as React from 'react'
import {
  AlignLeft,
  File,
  FileText,
  FileType,
  FileX2,
  Image,
  LockKeyhole,
  NotebookPen,
  Presentation,
  type LucideIcon,
} from 'lucide-react'
import type { FileKind } from '@/lib/model/types'
import { cn } from '@/lib/utils'

// Plan 60 §4: a tinted tile per kind (all glyph/tile pairs ≥ 5:1), glyph at half the tile size. No type label in the
// tile: the kind is in the row meta. `missing` = the record exists but the file is gone from disk. `locked` = a
// password lock keeps its contents hidden: a lock badge on the tile, and the tile is announced as "Locked".
export type FileIconSize = 24 | 28 | 32 | 36 | 44

export const KIND_GLYPH: Record<FileKind, LucideIcon> = {
  pdf: FileText,
  markdown: NotebookPen,
  docx: FileType,
  pptx: Presentation,
  image: Image,
  text: AlignLeft,
  other: File,
}

const KIND_TONE: Record<FileKind, string> = {
  pdf: 'bg-kind-pdf-soft text-kind-pdf',
  markdown: 'bg-kind-markdown-soft text-kind-markdown',
  docx: 'bg-kind-docx-soft text-kind-docx',
  pptx: 'bg-kind-pptx-soft text-kind-pptx',
  image: 'bg-kind-image-soft text-kind-image',
  text: 'bg-kind-text-soft text-kind-text',
  other: 'bg-kind-text-soft text-kind-text',
}

const TILE: Record<FileIconSize, string> = {
  24: 'size-6 rounded-sm',
  28: 'size-7 rounded-sm',
  32: 'size-8 rounded-md',
  36: 'size-9 rounded-md',
  44: 'size-11 rounded-lg',
}
const GLYPH: Record<FileIconSize, string> = {
  24: 'size-3',
  28: 'size-3.5',
  32: 'size-4',
  36: 'size-[18px]',
  44: 'size-[22px]',
}

export interface FileIconProps extends Omit<React.ComponentPropsWithoutRef<'span'>, 'children'> {
  kind: FileKind
  size?: FileIconSize
  missing?: boolean
  locked?: boolean
}

const BADGE: Record<FileIconSize, string> = {
  24: 'size-3.5 -right-1 -bottom-1',
  28: 'size-4 -right-1 -bottom-1',
  32: 'size-4 -right-1 -bottom-1',
  36: 'size-[18px] -right-1 -bottom-1',
  44: 'size-5 -right-1 -bottom-1',
}

export const FileIcon = React.forwardRef<HTMLSpanElement, FileIconProps>(function FileIcon(
  { kind, size = 36, missing = false, locked = false, className, ...props },
  ref,
) {
  const Glyph = missing ? FileX2 : (KIND_GLYPH[kind] ?? File)
  return (
    <span
      ref={ref}
      {...(locked ? { role: 'img', 'aria-label': 'Locked' } : { 'aria-hidden': true })}
      data-slot="file-icon"
      data-kind={kind}
      data-locked={locked || undefined}
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center',
        TILE[size],
        missing ? 'bg-mist-100 text-mist-600' : KIND_TONE[kind],
        className,
      )}
      {...props}
    >
      <Glyph className={GLYPH[size]} strokeWidth={1.75} aria-hidden="true" />
      {locked && (
        <span
          aria-hidden="true"
          className={cn(
            'absolute grid place-items-center rounded-full bg-action-hover text-white ring-2 ring-surface',
            BADGE[size],
          )}
        >
          <LockKeyhole className="size-2.5" strokeWidth={2.25} />
        </span>
      )}
    </span>
  )
})
