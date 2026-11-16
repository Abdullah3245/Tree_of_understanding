// src/app/useReturnFocus.ts — focus goes back where it was when a dialog closes (WCAG 2.4.3).
//
// Radix returns focus to a `DialogTrigger`. The shell opens most dialogs from the store instead (⌘K, menus, toolbar
// buttons, commands), so Radix has no trigger and focus fell to <body>. This hook records the element that had focus
// when the dialog opened and gives it back on close; when that element is gone (the button re-rendered, the page
// changed) focus lands on a stable target: `main#main` by default.
import { useCallback, useLayoutEffect, useRef } from 'react'

const DIALOG = '[role="dialog"], [role="alertdialog"]'
const OPEN_DIALOG = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]'

/** The last element outside any dialog that had focus when a dialog opened (shared: a dialog opened from the palette
 * returns to what the palette would have returned to). */
let lastOutside: HTMLElement | null = null

const focusable = (el: HTMLElement | null): el is HTMLElement =>
  !!el && el.isConnected && !el.matches(':disabled') && !el.closest('[inert]')

export function focusFallback(): HTMLElement | null {
  return document.getElementById('main')
}

/**
 * Call with the dialog's `open` state; pass the returned handler to `DialogContent`'s `onCloseAutoFocus`.
 * `redirect`, when it returns an element, wins over the remembered one (e.g. the heading of a map just created).
 */
export function useReturnFocus(open: boolean, redirect?: () => HTMLElement | null) {
  const origin = useRef<HTMLElement | null>(null)
  const redirectRef = useRef(redirect)
  useLayoutEffect(() => {
    redirectRef.current = redirect
  })

  // A layout effect runs before Radix moves focus into the dialog (its FocusScope does that in a passive effect).
  useLayoutEffect(() => {
    if (!open) return
    const el = document.activeElement
    if (el instanceof HTMLElement && el !== document.body && !el.closest(DIALOG)) {
      lastOutside = el
      origin.current = el
    } else {
      origin.current = lastOutside
    }
  }, [open])

  return useCallback((event: Event) => {
    event.preventDefault()
    // Another dialog took over (a palette command opened one): leave focus to it.
    if (document.querySelector(OPEN_DIALOG)) return
    const redirected = redirectRef.current?.() ?? null
    const target = [redirected, origin.current].find(focusable) ?? focusFallback()
    origin.current = null
    target?.focus({ preventScroll: true })
  }, [])
}
