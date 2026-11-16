// src/app/workspaceLabel.ts — the workspace name as the status bar and Settings › Folder show it.

/** A workspace name that already ends in a file count ("Scale test · 583 files") loses it: the bar adds the count of
 * files it can show (Demo mode hides private ones), so it is never said twice or with two different numbers. */
export function workspaceLabel(name: string): string {
  return name.replace(/\s*·\s*[\d,]+\s+files?\s*$/i, '') || name
}
