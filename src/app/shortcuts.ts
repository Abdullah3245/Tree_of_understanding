// src/app/shortcuts.ts — the shell's global keyboard shortcuts (plan 60 §5, PLAN D14). Mounted once by AppShell.
//   ⌘K / Ctrl+K   command palette (toggles; works from inside text fields; does not open over another dialog)
//   ⌘\ / Ctrl+\   sidebar ↔ rail
//   ⌘, / Ctrl+,   Settings › Your workspace
//   (⌘⇧L lock now is bound by the privacy area's usePrivacyShortcuts, mounted in PrivacyGate: one binding, PLAN D14)
//   ?             help guide (outside text fields)
//   ⌘Z / ⇧⌘Z      undo / redo, via the store's useHistoryShortcuts
import { useEffect, useLayoutEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import { shell } from '@/app/shellStore'
import { useAppStore } from '@/lib/store'
import { useHistoryShortcuts } from '@/lib/store/hooks'

/** Where ⌘, and the profile menu's "Settings" land: the first section, "Your workspace" (PLAN D13, plan 50 §5). */
export const SETTINGS_HOME = '/settings/profile'

export interface ShortcutHandlers {
  toggleSidebar(): void
}

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el || typeof el.tagName !== 'string') return false
  return el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName)
}

/** An open dialog in the DOM: any `@/components/ui/dialog` (Radix sets no aria-modal, so match its slot and state),
 *  or a hand-built modal such as the workspace gate. A closing dialog has `data-state="closed"` and does not count. */
const OPEN_MODAL = '[data-slot="dialog-content"][data-state="open"], [role="dialog"][aria-modal="true"]'

/** True while a modal surface is open: a shell dialog, any other area's dialog, or the relationship popover.
 *  Callers check `paletteOpen` first, since the palette is itself a dialog. */
export function modalOpen(): boolean {
  return (
    shell().dialog !== null ||
    useAppStore.getState().pendingLink !== null ||
    document.querySelector(OPEN_MODAL) !== null
  )
}

export function useGlobalShortcuts({ toggleSidebar }: ShortcutHandlers): void {
  const navigate = useNavigate()
  // Handlers read the latest values through a ref so the listener is attached once.
  const latest = useRef({ navigate, toggleSidebar })
  useLayoutEffect(() => {
    latest.current = { navigate, toggleSidebar }
  })

  useHistoryShortcuts()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return
      if (useAppStore.getState().prefs.locked) return
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()
      const { navigate, toggleSidebar } = latest.current

      if (mod && !e.altKey && !e.shiftKey && key === 'k') {
        e.preventDefault()
        const s = shell()
        if (s.paletteOpen) {
          s.setPaletteOpen(false)
          return
        }
        // A dialog (the shell's, or another area's: share, passcode, relationship…) owns focus; the palette would
        // open over it and leave two modal layers fighting for the focus trap.
        if (modalOpen()) return
        s.setPaletteOpen(true)
        return
      }
      if (mod && !e.altKey && !e.shiftKey && (key === '\\' || e.code === 'Backslash')) {
        e.preventDefault()
        toggleSidebar()
        return
      }
      if (mod && !e.altKey && !e.shiftKey && (key === ',' || e.code === 'Comma')) {
        e.preventDefault()
        shell().setPaletteOpen(false)
        shell().closeDialog()
        navigate(SETTINGS_HOME) // PLAN D13: shortcuts go to /settings/<section>
        return
      }
      if (e.key === '?' && !mod && !e.altKey && !isTypingTarget(e.target)) {
        if (shell().paletteOpen || modalOpen()) return
        e.preventDefault()
        shell().openDialog({ kind: 'help' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
