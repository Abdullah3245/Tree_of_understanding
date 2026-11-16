import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

export interface ScrollEdges {
  /** true when content is hidden above the top edge */
  start: boolean
  /** true when content is hidden below the bottom edge */
  end: boolean
}

/**
 * Tracks whether a vertical scroller has content beyond its top / bottom edge, to drive 32 px fade masks.
 * Pattern lifted from the React Bits Pro App UI blocks (command-menu-1, list-12, data-table-5).
 * Usage: const { ref, edges, onScroll } = useScrollFade<HTMLDivElement>()
 *        <div ref={ref} onScroll={onScroll} className="overflow-y-auto" />
 */
export function useScrollFade<T extends HTMLElement>(): {
  ref: RefObject<T>
  edges: ScrollEdges
  onScroll: () => void
} {
  const ref = useRef<T>(null)
  const [edges, setEdges] = useState<ScrollEdges>({ start: false, end: false })

  const onScroll = useCallback(() => {
    const el = ref.current
    if (!el) return
    const start = el.scrollTop > 1
    const end = Math.ceil(el.scrollTop + el.clientHeight) < el.scrollHeight - 1
    setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }))
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el || typeof ResizeObserver === 'undefined') return
    // The observer fires once on observe(), which performs the initial measurement.
    const observer = new ResizeObserver(onScroll)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    return () => observer.disconnect()
  }, [onScroll])

  return { ref, edges, onScroll }
}
