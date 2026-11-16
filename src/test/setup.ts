import 'fake-indexeddb/auto'
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
afterEach(() => {
  cleanup()
})

// jsdom has no matchMedia / IntersectionObserver / ResizeObserver. React Bits components (StaggeredText,
// BlurHighlight via Motion's useInView, Flicker) and Radix call them on mount, so every component test needs these.
class NoopObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return []
  }
}
globalThis.IntersectionObserver ??= NoopObserver as unknown as typeof IntersectionObserver
globalThis.ResizeObserver ??= NoopObserver as unknown as typeof ResizeObserver
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
  dispatchEvent: () => false,
})) as unknown as typeof window.matchMedia

// jsdom has no layout, so no Element.scrollIntoView; listboxes (ConceptPicker, the palette) keep the active option in
// view with it.
Element.prototype.scrollIntoView ??= function scrollIntoView() {}
