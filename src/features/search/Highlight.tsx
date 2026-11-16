import { Fragment } from 'react'
import type { Range } from '@/lib/search'
import { cn } from '@/lib/utils'

export interface HighlightProps {
  text: string
  ranges: readonly Range[]
  className?: string
}

/** Marks the matched words of a name or snippet. Ranges are [start, end) offsets into `text`. */
export function Highlight({ text, ranges, className }: HighlightProps) {
  if (!ranges.length) return <span className={className}>{text}</span>
  const parts: React.ReactNode[] = []
  let at = 0
  ranges.forEach(([start, end], i) => {
    if (start > at) parts.push(<Fragment key={`t${i}`}>{text.slice(at, start)}</Fragment>)
    parts.push(
      <mark key={`m${i}`} className="rounded-sm bg-blue-100 [box-decoration-break:clone] px-0.5 text-ink">
        {text.slice(start, end)}
      </mark>,
    )
    at = end
  })
  if (at < text.length) parts.push(<Fragment key="rest">{text.slice(at)}</Fragment>)
  return <span className={cn(className)}>{parts}</span>
}
