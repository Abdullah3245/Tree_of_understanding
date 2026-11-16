// src/features/map/popovers/placement.ts — which side an anchored map popover opens on.
export const POPOVER_PAD = 12
export const POPOVER_OFFSET = 14

export type AnchoredSide = 'top' | 'right' | 'bottom'

/**
 * The side a popover about `height` px tall opens on from client point `y` in a window `vh` px tall: below when it fits,
 * above when that fits, otherwise beside the point, where Radix can slide it vertically to stay on screen.
 */
export function sideFor(y: number, height: number, vh: number): AnchoredSide {
  const need = height + POPOVER_PAD + POPOVER_OFFSET
  if (vh - y >= need) return 'bottom'
  if (y >= need) return 'top'
  return 'right'
}
