// Sidebar width limits (plan 60 §5: 264 px default, resizable 224–320, saved in prefs.panelSizes.sidebar).
export const SIDEBAR_MIN = 224
export const SIDEBAR_MAX = 320
export const SIDEBAR_DEFAULT = 264
export const clampSidebar = (w: number): number =>
  Math.round(Math.min(SIDEBAR_MAX, Math.max(SIDEBAR_MIN, Number.isFinite(w) ? w : SIDEBAR_DEFAULT)))
