// src/lib/platform.ts — keyboard naming. `mod` is ⌘ on macOS and Ctrl elsewhere.

function detectMac(): boolean {
  if (typeof navigator === 'undefined') return false
  const nav = navigator as Navigator & { userAgentData?: { platform?: string } }
  const platform = nav.userAgentData?.platform ?? nav.platform ?? ''
  return /mac|iphone|ipad|ipod/i.test(platform) || /Mac OS X/.test(nav.userAgent ?? '')
}

/** True on macOS / iOS. Evaluated once at load. */
export const isMac: boolean = detectMac()

const MAC: Record<string, string> = {
  mod: '⌘',
  cmd: '⌘',
  meta: '⌘',
  ctrl: '⌃',
  alt: '⌥',
  option: '⌥',
  shift: '⇧',
}
const OTHER: Record<string, string> = {
  mod: 'Ctrl',
  cmd: 'Ctrl',
  meta: 'Win',
  ctrl: 'Ctrl',
  alt: 'Alt',
  option: 'Alt',
  shift: 'Shift',
}
const COMMON: Record<string, string> = {
  esc: 'Esc',
  escape: 'Esc',
  enter: '↵',
  return: '↵',
  tab: 'Tab',
  space: 'Space',
  backspace: '⌫',
  delete: 'Del',
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  plus: '+',
  minus: '−',
}

/**
 * Splits a shortcut like 'mod+k', 'shift+mod+z' or 'esc' into the labels to show, one per key:
 * formatKeys('shift+mod+z') → ['⇧', '⌘', 'Z'] on macOS, ['Shift', 'Ctrl', 'Z'] elsewhere.
 */
export function formatKeys(keys: string, mac: boolean = isMac): string[] {
  const table = mac ? MAC : OTHER
  return keys
    .split('+')
    .map((k) => k.trim())
    .filter(Boolean)
    .map((k) => {
      const key = k.toLowerCase()
      return (
        table[key] ?? COMMON[key] ?? (k.length === 1 ? k.toUpperCase() : k[0]!.toUpperCase() + k.slice(1))
      )
    })
}

/** One string for tooltips and aria-keyshortcuts-style text: '⌘K' on macOS, 'Ctrl+K' elsewhere. */
export function shortcutLabel(keys: string, mac: boolean = isMac): string {
  return formatKeys(keys, mac).join(mac ? '' : '+')
}
