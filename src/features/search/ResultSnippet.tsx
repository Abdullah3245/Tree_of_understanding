import { useMemo } from 'react'
import { demoPreview } from '@/lib/privacy/demo'
import { searchService, type FileHit } from '@/lib/search'
import { cn } from '@/lib/utils'
import { Highlight } from '@/features/search/Highlight'

export interface ResultSnippetProps {
  hit: Pick<FileHit, 'entry' | 'terms'>
  maxChars?: number
  className?: string
  /** Lines to show; 1 in tables, 2 in the palette. */
  lines?: 1 | 2
}

/**
 * The passage of a file's text around the matched words. A personal note in Demo mode shows redacted, blurred text
 * (never its words) with a screen-reader line instead. Renders nothing when the file has no text in memory yet.
 */
export function ResultSnippet({ hit, maxChars = 180, className, lines = 1 }: ResultSnippetProps) {
  const { entry, terms } = hit
  const snippet = useMemo(
    // A password-locked file shows no passage: its words stay hidden until it is unlocked.
    () => (terms.length && !entry.locked ? searchService.snippet(entry.path, terms, maxChars) : null),
    [entry.path, entry.locked, terms, maxChars],
  )
  if (!snippet?.text) return null
  const preview = demoPreview(entry, snippet.text)
  const clamp = lines === 1 ? 'line-clamp-1' : 'line-clamp-2'
  if (preview.blurred)
    return (
      <span className={cn('relative block text-xs text-ink-muted', className)}>
        <span aria-hidden="true" className={cn('block blur-sm select-none', clamp)}>
          {preview.text}
        </span>
        <span className="sr-only">Preview hidden in Demo mode</span>
      </span>
    )
  return (
    <span
      className={cn('block text-xs leading-4 text-ink-muted', clamp, className)}
      data-slot="result-snippet"
    >
      <Highlight text={snippet.text} ranges={snippet.ranges} />
    </span>
  )
}
