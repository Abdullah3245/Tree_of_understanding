// src/lib/privacy/share.ts — "share a map by link": HARD-CODED ON PURPOSE (technical requirements, last table).
// The settings are saved in the .tou file and the link is copied; no server exists, so nothing is ever sent or received.
import type { ConceptMap, Id, MapShare } from '@/lib/model/types'

/** `${origin}${pathname}#/map/${mapId}?share=${token}` — everything after # stays in the browser, by design. */
export function shareUrl(
  mapId: Id,
  token: string,
  location: Pick<Location, 'origin' | 'pathname'> = window.location,
): string {
  return `${location.origin}${location.pathname}#/map/${encodeURIComponent(mapId)}?share=${encodeURIComponent(token)}`
}
export function shareSummary(share: MapShare | undefined): string {
  if (!share?.enabled) return 'Not shared'
  return `${share.audience === 'class' ? 'My class' : 'Anyone with the link'} · ${share.canEdit ? 'can edit' : 'can view'}`
}
/** What a `?share=` link means in THIS browser. none = no share parameter · ok = the map is here and the link is current ·
 *  off = sharing was turned off · stale = an old link (the token changed) · not-here = the map is not in this workspace. */
export type ShareLinkState = 'none' | 'ok' | 'off' | 'stale' | 'not-here'
export function readShareLink(
  mapById: ReadonlyMap<Id, ConceptMap>,
  mapId: Id | undefined,
  token: string | null | undefined,
): ShareLinkState {
  if (!token) return 'none'
  const map = mapId ? mapById.get(mapId) : undefined
  if (!map) return 'not-here'
  if (!map.share?.enabled) return 'off'
  return map.share.token === token ? 'ok' : 'stale'
}
/** True when the link reached the clipboard. False (never a throw) when the browser refused: the dialog then selects the
 *  link field so the student can press ⌘C. Must be called from a click. */
export async function copyShareLink(
  url: string,
  clipboard: Pick<Clipboard, 'writeText'> | undefined = globalThis.navigator?.clipboard,
): Promise<boolean> {
  try {
    if (!clipboard) return false
    await clipboard.writeText(url)
    return true
  } catch {
    return false
  }
}
