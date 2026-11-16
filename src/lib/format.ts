// src/lib/format.ts — numbers, sizes, dates and kinds as the UI prints them (plan 60 §10).
import type { EpochMs, FileKind } from '@/lib/model/types'

/** Decimal units, one decimal from kB up: "812 B", "1.6 kB", "2.4 MB", "1.1 GB". */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '—'
  if (n < 1000) return `${Math.round(n)} B`
  const units = ['kB', 'MB', 'GB', 'TB']
  let value = n / 1000
  let i = 0
  while (value >= 999.95 && i < units.length - 1) {
    value /= 1000
    i++
  }
  return `${value.toFixed(1)} ${units[i]}`
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const pad2 = (n: number) => String(n).padStart(2, '0')
const startOfDay = (ms: number) => {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/**
 * Relative time for lists: "just now", "5 min ago", "Today 14:20", "Yesterday", "3 days ago", "Nov 3",
 * "Nov 3, 2025". Future times (clock skew) read "just now".
 */
export function formatRelative(ms: EpochMs, now: number = Date.now()): string {
  const diff = now - ms
  if (diff < MINUTE) return 'just now'
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min ago`
  const today = startOfDay(now)
  const d = new Date(ms)
  if (ms >= today) return `Today ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
  const days = Math.round((today - startOfDay(ms)) / DAY)
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  const label = `${MONTHS[d.getMonth()]} ${d.getDate()}`
  return d.getFullYear() === new Date(now).getFullYear() ? label : `${label}, ${d.getFullYear()}`
}

/** Full date and time for `title` attributes: "Nov 3, 2026, 14:20". */
export function formatDate(ms: EpochMs): string {
  const d = new Date(ms)
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`
}

const KIND_LABEL: Record<FileKind, string> = {
  pdf: 'PDF',
  markdown: 'Markdown',
  docx: 'Word',
  pptx: 'Slides',
  image: 'Image',
  text: 'Text',
  other: 'File',
}

/** "PDF", "Markdown", "Word", "Slides", "Image", "Text", "File". */
export function kindLabel(kind: FileKind): string {
  return KIND_LABEL[kind] ?? 'File'
}
