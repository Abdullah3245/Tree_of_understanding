// src/features/file/PreviewCard.tsx — the Preview card of the file panel: the file's own words (or image), a skeleton
// while they load, and a plain sentence for every case where there is nothing to show. In Demo mode a personal note is
// shown only as redacted, blurred text (demoPreview) — never the real words, never the image. A password-locked file
// is not even read: the card shows the lock and an Unlock button instead.
import { useId, type ReactNode } from 'react'
import { EyeOff, LockKeyhole } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SkeletonLines } from '@/components/ui/skeleton'
import type { FileEntry } from '@/lib/model/types'
import { BLUR_PLACEHOLDER, demoPreview } from '@/lib/privacy'
import { FILE_LOCK_COPY } from '@/features/privacy/copy'
import { previewBlocks, useFilePreview, type PreviewDeps } from './preview'

export interface PreviewCardProps {
  file: FileEntry
  deps?: PreviewDeps
  /** Locked file: the card's Unlock button. */
  onUnlock?(): void
  /** Unlocked file: "Lock again" in the card's header. */
  onRelock?(): void
}

const MESSAGE = {
  empty: 'There is no text to preview in this file.',
  unsupported: 'No preview for this kind of file. Open it to see it.',
  'too-large': 'This file is too large to preview here. Open it to see it.',
  failed: "Couldn't read a preview. Open the file to see it.",
  missing: 'This file is no longer on disk, so there is nothing to preview.',
} as const

export function PreviewCard({ file, deps, onUnlock, onRelock }: PreviewCardProps) {
  // A locked file is never read: no text from the cache, no bytes from the folder.
  const state = useFilePreview(file.locked ? undefined : file, deps)
  const headingId = useId()

  let body: ReactNode
  if (file.locked) {
    body = <LockedPreview onUnlock={onUnlock} />
  } else if (file.missing) {
    body = <Message>{MESSAGE.missing}</Message>
  } else if (state.status === 'loading') {
    body = (
      <div role="status" aria-label="Loading preview">
        <SkeletonLines lines={5} />
      </div>
    )
  } else if (file.blurPreview) {
    const text = state.status === 'text' ? state.text : null
    body = <BlurredPreview text={demoPreview(file, text).text || BLUR_PLACEHOLDER} />
  } else if (state.status === 'text') {
    body = <TextPreview text={state.text} />
  } else if (state.status === 'image') {
    body = (
      <img
        src={state.url}
        alt={`Preview of ${file.name}`}
        className="mx-auto max-h-56 w-auto rounded-md object-contain"
        draggable={false}
      />
    )
  } else {
    body = <Message>{MESSAGE[state.status]}</Message>
  }

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3 rounded-lg bg-muted p-4"
      data-testid="file-preview"
    >
      <div className="flex min-h-5 items-center justify-between gap-2">
        <h3 id={headingId} className="text-xs font-bold text-ink-muted">
          Preview
        </h3>
        {file.hasLock && !file.locked && onRelock && (
          <Button variant="ghost" size="sm" className="-my-1.5 -mr-2 h-7 px-2 text-xs" onClick={onRelock}>
            <LockKeyhole aria-hidden="true" strokeWidth={1.75} />
            {FILE_LOCK_COPY.panel.lockAgain}
          </Button>
        )}
      </div>
      {/* The file's words replace the skeleton with a 180 ms fade (plan 60 §3 "Skeleton"). */}
      <div
        key={file.locked ? 'locked' : state.status === 'loading' && !file.missing ? 'loading' : 'ready'}
        className="animate-content-in"
      >
        {body}
      </div>
    </section>
  )
}

function Message({ children }: { children: ReactNode }) {
  return <p className="text-sm text-ink-muted">{children}</p>
}

function TextPreview({ text }: { text: string }) {
  const blocks = previewBlocks(text)
  return (
    <div className="flex max-w-[62ch] flex-col gap-2.5 text-sm leading-relaxed text-ink">
      {blocks.map((b, i) =>
        b.kind === 'title' ? (
          <p key={i} className="font-display text-lg leading-snug font-bold text-ink">
            {b.text}
          </p>
        ) : b.kind === 'heading' ? (
          <p key={i} className="pt-1 text-sm font-bold text-ink">
            {b.text}
          </p>
        ) : (
          <p key={i} className="text-ink-muted">
            {b.text}
          </p>
        ),
      )}
    </div>
  )
}

/** Redacted text under a blur. The words in the DOM are already replaced, so the blur is decoration, not protection. */
function BlurredPreview({ text }: { text: string }) {
  return (
    <div className="relative" data-testid="blurred-preview">
      <div
        aria-hidden="true"
        className="pointer-events-none max-w-[62ch] text-sm leading-relaxed whitespace-pre-line text-ink-muted blur-[6px] select-none"
      >
        {text.slice(0, 600)}
      </div>
      <div className="absolute inset-0 flex items-center justify-center">
        <p className="flex items-center gap-2 rounded-full bg-surface/95 px-3 py-1.5 text-xs font-bold text-ink shadow-xs ring-1 ring-line">
          <EyeOff className="size-4 text-mist-700" strokeWidth={1.75} aria-hidden="true" />
          Personal note hidden in Demo mode.
        </p>
      </div>
    </div>
  )
}

/** In place of the preview while the file is locked: what happened, and the one way forward. */
function LockedPreview({ onUnlock }: { onUnlock?(): void }) {
  return (
    <div className="flex flex-col items-start gap-3 py-1" data-testid="locked-preview">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-md bg-blue-100 text-blue-700">
          <LockKeyhole className="size-[18px]" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-ink">{FILE_LOCK_COPY.preview.title}</p>
          <p className="max-w-[48ch] text-sm text-ink-muted">{FILE_LOCK_COPY.preview.body}</p>
        </div>
      </div>
      {onUnlock && (
        <Button size="sm" className="ml-12" onClick={onUnlock}>
          {FILE_LOCK_COPY.preview.unlock}
        </Button>
      )}
    </div>
  )
}
