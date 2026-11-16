// src/features/privacy/BlurredPreview.tsx — a personal note's preview in Demo mode (plan 50 §1 "Blur", §2.2).
// Never blur real words with CSS alone: the text is redacted (every letter and digit replaced) before it reaches the
// DOM, then blurred for the look. Screen readers, copy, find-in-page and DevTools never see the note's words.
import { EyeOff } from 'lucide-react'
import { redactText } from '@/lib/privacy/demo'
import { cn } from '@/lib/utils'
import { DEMO_COPY } from '@/features/privacy/copy'

export interface BlurredPreviewProps {
  /** Usually `demoPreview(entry, text).text`. Redacted again here, so passing raw text by mistake still leaks nothing. */
  text: string
  /** Lines of placeholder shape to show at most. */
  lines?: number
  className?: string
}

export function BlurredPreview({ text, lines = 6, className }: BlurredPreviewProps) {
  const shape = redactText(text).split('\n').slice(0, lines).join('\n')
  return (
    <figure
      data-blurred="true"
      role="img"
      aria-label={DEMO_COPY.blurredLabel}
      className={cn(
        'relative isolate overflow-hidden rounded-lg border border-line bg-mist-100 p-4 select-none',
        className,
      )}
    >
      <p
        aria-hidden="true"
        className="line-clamp-6 text-sm leading-6 whitespace-pre-line text-mist-700 blur-xs"
      >
        {shape}
      </p>
      <figcaption
        aria-hidden="true"
        className="absolute inset-0 flex items-center justify-center bg-mist-100/40"
      >
        <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs font-bold text-mist-800 shadow-xs">
          <EyeOff className="size-3.5" strokeWidth={1.75} aria-hidden="true" />
          {DEMO_COPY.blurredCaption}
        </span>
      </figcaption>
    </figure>
  )
}
