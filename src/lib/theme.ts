// src/lib/theme.ts — light / dark appearance. The choice lives in Preferences (`theme`, IndexedDB) and is mirrored to
// localStorage so main.tsx can apply it before the first paint: IndexedDB is async, and a dark-mode user would
// otherwise see a white flash on every load. "system" follows the OS setting and changes with it live.
import { useEffect, useSyncExternalStore } from 'react'
import type { ThemePreference } from '@/lib/model/types'

export type ResolvedTheme = 'light' | 'dark'

const STORAGE_KEY = 'tou-theme'
const QUERY = '(prefers-color-scheme: dark)'
/** The browser chrome colour (meta theme-color) for each theme: the page background. */
const CHROME: Record<ResolvedTheme, string> = { light: '#F4FCFB', dark: '#0F1D26' }

const systemDark = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches

export function resolveTheme(pref: ThemePreference): ResolvedTheme {
  if (pref === 'system') return systemDark() ? 'dark' : 'light'
  return pref
}

/** The preference saved by the last session, read synchronously at boot (null on a first visit or without storage). */
export function readStoredTheme(): ThemePreference | null {
  try {
    const v = window.localStorage.getItem(STORAGE_KEY)
    return v === 'light' || v === 'dark' || v === 'system' ? v : null
  } catch {
    return null
  }
}

let current: ResolvedTheme = 'light'
let lastPref: ThemePreference = 'system'
/** Pages that must show the exact brand colours (Hello world, Hello styles: R1/R2 evidence) hold light mode. */
let lightHolds = 0
const listeners = new Set<() => void>()

/** Puts the theme on <html> (class `dark`, color-scheme, theme-color) and remembers the preference for the next boot. */
export function applyTheme(pref: ThemePreference): ResolvedTheme {
  lastPref = pref
  const resolved = lightHolds > 0 ? 'light' : resolveTheme(pref)
  const root = document.documentElement
  const flips = root.classList.contains('dark') !== (resolved === 'dark')
  if (flips) root.classList.add('theme-switching') // index.css: no colour eases while the theme flips
  root.classList.toggle('dark', resolved === 'dark')
  root.style.colorScheme = resolved
  if (flips) {
    void root.offsetWidth // restyle now, with transitions off, so no fade starts…
    root.classList.remove('theme-switching') // …then hand transitions back (hover, the switch's thumb)
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', CHROME[resolved])
  try {
    window.localStorage.setItem(STORAGE_KEY, pref)
  } catch {
    /* private window or storage blocked: the theme still applies for this session */
  }
  if (resolved !== current) {
    current = resolved
    listeners.forEach((l) => l())
  }
  return resolved
}

/** Shows light mode until the returned release function runs (then the saved preference applies again). */
export function holdLightTheme(): () => void {
  lightHolds++
  applyTheme(lastPref)
  let released = false
  return () => {
    if (released) return
    released = true
    lightHolds--
    applyTheme(lastPref)
  }
}

/** Calls `onChange` whenever the OS switches between light and dark. Returns the unsubscribe function. */
export function watchSystemTheme(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const mq = window.matchMedia(QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
const snapshot = () => current

/** The theme on screen right now, for the few places that paint with JS colours (canvas backdrops). */
export function useResolvedTheme(): ResolvedTheme {
  return useSyncExternalStore(subscribe, snapshot, snapshot)
}

/** Keeps the page in light mode while the calling component is mounted (pages that document the brand colours). */
export function useLightTheme(): void {
  useEffect(() => holdLightTheme(), [])
}
