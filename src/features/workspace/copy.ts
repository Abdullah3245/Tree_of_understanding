// src/features/workspace/copy.ts — strings only the workspace screens show (plan 60 §6.6, §6.9). Shared lines stay in
// @/lib/copy (CONNECTION, SAVE_STATE); data-layer toasts live in @/lib/store/messages.
import { plural } from '@/lib/copy'
import { TOU_FILENAME } from '@/lib/model/types'

export const OPEN_FOLDER = {
  title: 'Map your own course folder',
  description:
    'Pick the folder where you keep your course files. Tree of Understanding reads it where it is.',
  promises: {
    local: 'Your files stay on this computer. Nothing is uploaded.',
    index: `One small index file, ${TOU_FILENAME}, is added to the folder.`,
    link: 'Linking never copies or moves a file.',
  },
  previewLabel: 'What changes in your folder',
  previewFolder: 'School',
  previewChildren: ['Algorithms', 'Biology', 'Lecture notes'],
  previewNew: 'Added',
  hint: 'Choose a folder inside Documents, for example Documents/School.',
  unsupported: 'Opening a folder needs desktop Chrome or Edge. You can keep exploring the sample workspace.',
  cancel: 'Cancel',
  choose: 'Choose folder',
  failed: (reason: string) => `Couldn't open that folder. ${reason}`,
  reasons: {
    permission: 'Chrome did not allow access to it. Choose it again and select “View files” or “Edit files”.',
    'not-found': 'It was moved or deleted while it was being read.',
    'folder-missing': 'It was moved or deleted while it was being read.',
    other: 'Something went wrong while reading it. Try again.',
  } as Record<string, string>,
} as const

export const GATE = {
  title: (name: string) => `Reading ${name}`,
  lede: 'Everything happens on this computer.',
  steps: {
    listing: 'Listing files',
    indexing: 'Building your index',
    reading: 'Reading text for search',
  },
  found: (n: number) => `${plural(n, 'file')} found`,
  listingNow: 'Looking through every subfolder…',
  indexingNow: `Opening ${TOU_FILENAME}…`,
  indexed: (concepts: number, maps: number) => `${plural(concepts, 'concept')} in ${plural(maps, 'map')}`,
  readingLater: 'Continues in the status bar while you work',
  readingNow: (done: number, total: number) => `${done} of ${total}`,
  waiting: 'Waiting',
} as const

export const EXTERNAL = {
  title: `${TOU_FILENAME} changed on disk`,
  body: "It was edited outside Tree of Understanding while you had unsaved changes. A backup of the version you don't keep is saved next to it.",
  diskLabel: 'Version on disk',
  diskWhen: (relative: string) => `Saved ${relative}`,
  mineLabel: 'Your changes',
  mineWhen: 'Kept safe in this browser',
  loadDisk: 'Load the version on disk',
  keepMine: 'Keep my changes',
  failed: "Couldn't settle the two versions. Both are still safe; try again.",
} as const

export const INDEX_PROGRESS = {
  label: 'Reading text for search',
  short: (done: number, total: number) => `Reading text · ${done} of ${total}`,
  restoring: 'Loading the search index…',
  failed: (n: number) => `${plural(n, 'file')} could not be read`,
} as const
