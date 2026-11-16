// src/app/routeInfo.ts — what the shell needs to know about the current route: the breadcrumb, the document title
// and whether the Map / Folders tabs apply. Pure, so it is unit-tested without a router.
import type { Id } from '@/lib/model/types'
import { APP_NAME } from '@/lib/copy'
import { SETTINGS_COPY } from '@/features/privacy/copy'

export type LibraryScope = 'all' | 'recent' | 'unlinked'
export const LIBRARY_LABEL: Record<LibraryScope, string> = {
  all: 'All files',
  recent: 'Recent',
  unlinked: 'Unlinked files',
}
/** The breadcrumb names the section exactly as the Settings page's own section list does (W5 owns the copy). */
const SETTINGS_SECTION_KEYS = [
  'profile',
  'workspace',
  'demo',
  'lock',
  'network',
  'sync',
  'data',
  'keyboard',
] as const
export const SETTINGS_LABEL: Readonly<Record<string, string>> = Object.fromEntries(
  SETTINGS_SECTION_KEYS.map((id) => [id, SETTINGS_COPY[id].nav]),
)

export interface Crumb {
  label: string
  /** Set on every crumb but the last (the current page). */
  to?: string
}
export type RouteKind = 'home' | 'map' | 'library' | 'settings' | 'lab' | 'other'
export interface RouteInfo {
  kind: RouteKind
  mapId: Id | null
  view: 'map' | 'folders'
  scope: LibraryScope | null
  crumbs: Crumb[]
  /** Never contains a file name (plan 50 §8). */
  title: string
}

const isScope = (s: string | undefined): s is LibraryScope =>
  s === 'all' || s === 'recent' || s === 'unlinked'
const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}

/** `mapName` resolves a map id to its display name (undefined when the map does not exist). */
export function describeRoute(
  pathname: string,
  search: string,
  mapName: (id: Id) => string | undefined,
): RouteInfo {
  const parts = pathname.split('/').filter(Boolean).map(decode)
  const params = new URLSearchParams(search)
  const base = { mapId: null, view: 'map' as const, scope: null }
  const titled = (label: string) => `${label} · ${APP_NAME}`

  if (parts.length === 0) return { ...base, kind: 'home', crumbs: [{ label: 'Home' }], title: titled('Home') }
  const [head, second] = parts
  if (head === 'map' && second) {
    const name = mapName(second) ?? 'Missing map'
    const view = params.get('view') === 'folders' ? 'folders' : 'map'
    return {
      kind: 'map',
      mapId: second,
      view,
      scope: null,
      crumbs: [{ label: 'Your maps', to: '/' }, { label: name }],
      title: titled(view === 'folders' ? `${name} folders` : name),
    }
  }
  if (head === 'library') {
    const scope = isScope(second) ? second : 'all'
    return {
      ...base,
      kind: 'library',
      scope,
      crumbs: [{ label: 'Library', to: '/library/all' }, { label: LIBRARY_LABEL[scope] }],
      title: titled(LIBRARY_LABEL[scope]),
    }
  }
  if (head === 'settings') {
    const section = second && Object.hasOwn(SETTINGS_LABEL, second) ? SETTINGS_LABEL[second] : undefined
    return {
      ...base,
      kind: 'settings',
      crumbs: section
        ? [{ label: 'Settings', to: '/settings' }, { label: section }]
        : [{ label: 'Settings' }],
      title: titled('Settings'),
    }
  }
  if (head === 'lab') return { ...base, kind: 'lab', crumbs: [{ label: 'Lab' }], title: titled('Lab') }
  return { ...base, kind: 'other', crumbs: [{ label: APP_NAME }], title: APP_NAME }
}

/** Number of filter tokens (`type:`, `concept:` …) in a Library query, for the topbar filter badge (PLAN D15). */
export function countFilterTokens(q: string, parse: (input: string) => { filters: unknown[] }): number {
  return q.trim() ? parse(q).filters.length : 0
}
