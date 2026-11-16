// src/features/lab/labCopy.ts — the words of the Lab page that are data (kept out of the .tsx files so the components
// module exports components only).
import type { MetricName } from '@/lib/perf'
import type { CardStatus } from '@/features/lab/labStore'

export const STATUS_LABEL: Record<CardStatus, string> = {
  idle: 'Not run',
  running: 'Running',
  pass: 'Pass',
  fail: 'Fail',
  skipped: 'Skipped',
  manual: 'Manual',
}

/** What to do in the app so a timer gets its first sample. */
export const METRIC_HOW: Record<MetricName, string> = {
  scan: 'open a folder or reload this page',
  'index:first': 'run the R8 index check',
  boot: 'reload this page',
  reopen: 'reload this page',
  'search:query': 'type in search',
  'focus:update': 'select a concept on the map',
  'suggest:file': 'open an unlinked file or run the R10 check',
}

export interface ManualStep {
  id: string
  requirement: string
  title: string
  how: string
}

/** Mirrors docs/evidence.md: the checks a script cannot make for you. */
export const MANUAL_STEPS: readonly ManualStep[] = [
  {
    id: 'M1',
    requirement: 'R1',
    title: 'Hello world in the built app',
    how: 'Run npm run build and npm run preview, open /hello in a 1280 × 800 Chrome window, then do the same on npm run dev.',
  },
  {
    id: 'M2',
    requirement: 'R2',
    title: 'Styles at 100 % zoom',
    how: 'Open /styles at 100 % zoom: five swatches, three type samples, thirteen icons, six components in four states.',
  },
  {
    id: 'M3',
    requirement: 'R3',
    title: 'Your own folder',
    how: 'Open a folder of 200 files or more. Hover the file count in the status bar ("Listed n files in x ms") or read scan in the Timers table: under 2 s. Open one file of each kind, reload, and expect no Reconnect banner.',
  },
  {
    id: 'M4',
    requirement: 'R4',
    title: 'Checksums before and after',
    how: 'Run npm run checksum on the folder, link one file to three concepts, run it again: the two lists match.',
  },
  {
    id: 'M5',
    requirement: 'R5',
    title: 'Frames in the Performance panel',
    how: 'Open the Fifty concepts map, select Concept 1 and press 1 for 100 %, then record 5 s of wheel zoom and drag pan in Chrome DevTools: no frame over 20 ms, 50 fps or more.',
  },
  {
    id: 'M7',
    requirement: 'R7',
    title: 'Drag from Finder',
    how: 'Drag a PDF from Finder or Explorer onto a concept: the concept highlights, the label dialog opens, the link is made.',
  },
  {
    id: 'M10',
    requirement: 'R10',
    title: 'Suggestions on real lecture files',
    how: 'Put 10 openly licensed lecture PDFs and an r10-expected.json answer key in a folder of your own, open it, and click "Run on this folder" on the R10 card: 8 of 10 right, each under 1 s, no request to another host.',
  },
  {
    id: 'M11',
    requirement: 'R11',
    title: 'Network panel',
    how: 'With Preserve log on, run the Jimmy flow: only this computer, fonts.googleapis.com and fonts.gstatic.com appear. Filter by a file name: no rows.',
  },
]
