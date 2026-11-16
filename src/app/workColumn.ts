// src/app/workColumn.ts — where the working column sits, for overlays that centre on it (the toast stack).

/**
 * The horizontal centre of the working column: `main#main`, minus a details panel docked on its right edge (map,
 * Folders, Library drawer). Null before layout (the stack then falls back to the bottom-right corner).
 */
export function workColumnCentre(): number | null {
  const main = document.getElementById('main')
  if (!main) return null
  const box = main.getBoundingClientRect()
  if (box.width === 0) return null
  let right = box.right
  for (const aside of Array.from(main.querySelectorAll('aside'))) {
    const r = aside.getBoundingClientRect()
    // docked: touches the right edge, full-height-ish, and not the whole column
    if (
      r.width > 0 &&
      r.width < box.width * 0.6 &&
      Math.abs(r.right - box.right) < 2 &&
      r.height > box.height / 2
    )
      right = Math.min(right, r.left)
  }
  return (box.left + right) / 2
}
