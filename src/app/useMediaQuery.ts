import { useCallback, useSyncExternalStore } from 'react'

/** The token breakpoint `desk` (75rem = 1200 px): the full sidebar fits from here up; below it the sidebar is a rail. */
export const DESK_QUERY = '(min-width: 75rem)'

/** Subscribes to a media query. Without `window.matchMedia` (SSR, old test setups) it reports `fallback`. */
export function useMediaQuery(query: string, fallback = true): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined
      const list = window.matchMedia(query)
      list.addEventListener?.('change', notify)
      return () => list.removeEventListener?.('change', notify)
    },
    [query],
  )
  const read = () =>
    typeof window === 'undefined' || typeof window.matchMedia !== 'function'
      ? fallback
      : window.matchMedia(query).matches
  return useSyncExternalStore(subscribe, read, () => fallback)
}
