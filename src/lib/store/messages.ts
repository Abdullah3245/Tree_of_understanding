// src/lib/store/messages.ts — data-layer messages that src/lib/copy.ts (prototype parity strings) does not define.
// History labels name an undo step ("Undo: Link file"); toasts are full sentences.
import { plural } from '@/lib/copy'
import { TOU_FILENAME } from '@/lib/model/types'

export const HISTORY_LABEL = {
  createMap: 'Create map',
  editMap: 'Edit map',
  deleteMap: 'Delete map',
  starMap: 'Favourite map',
  shareMap: 'Share settings',
  createConcept: 'Create concept',
  editConcept: 'Edit concept',
  deleteConcept: 'Delete concept',
  moveConcept: 'Move concept',
  createEdge: 'Connect concepts',
  editEdge: 'Edit relationship',
  reverseEdge: 'Reverse connection',
  deleteEdge: 'Remove connection',
  createUnit: 'Create unit',
  renameUnit: 'Rename unit',
  deleteUnit: 'Delete unit',
  assignUnit: 'Change unit',
  collapseUnit: 'Collapse unit',
  expandUnit: 'Expand unit',
  collapseUnits: 'Collapse units',
  expandUnits: 'Expand units',
  linkFile: 'Link file',
  unlinkFile: 'Unlink file',
  editLink: 'Change relationship',
  starFile: 'Star file',
  privateFile: 'Mark private',
  publicFile: 'Unmark private',
  noteFile: 'Mark as personal note',
  plainFile: 'Unmark personal note',
  lockFile: 'Lock file',
  removeFileLock: 'Remove file lock',
  relinkFile: 'Relink file',
  forgetFile: 'Remove missing file',
  reset: 'Reset workspace',
} as const

export const STORE_TOAST = {
  readOnly: 'This workspace is open in another tab. Close that tab to make changes here.',
  linkedMany: (count: number, conceptName: string) =>
    `Linked ${count} files to ${conceptName} · no copies made`,
  mapDeleted: (name: string) => `Deleted “${name}”. Your files are untouched.`,
  conceptDeleted: (name: string) => `Deleted “${name}”. Its files are still in your library.`,
  edgeReversed: 'Direction reversed.',
  unitCreated: 'Unit created.',
  unitDeleted: 'Unit removed. Its concepts stay on the map.',
  relinked: (fileName: string | null) =>
    fileName ? `Connections moved to ${fileName}.` : 'Connections moved to the chosen file.',
  forgotten: 'Removed the missing file’s connections.',
  fileLocked: (fileName: string | null) =>
    `Locked ${fileName ?? 'the file'}. The file on your computer is not changed.`,
  fileLockRemoved: (fileName: string | null) => `Lock removed from ${fileName ?? 'the file'}.`,
  renameFollowed: (fileName: string | null) =>
    fileName
      ? `Followed a renamed file: ${fileName} keeps its connections.`
      : 'Followed a renamed file. Its connections are intact.',
  renamesFollowed: (count: number) => `Followed ${count} renamed files. Their connections are intact.`,
  storageUnavailable: 'Browser storage is unavailable. Changes will not be kept after you close this tab.',
  indexLoaded: `Loaded newer changes from ${TOU_FILENAME}.`,
  indexUnreadable: (backupName: string) => `The index file could not be read. It was kept as ${backupName}.`,
  indexKeptDisk: (backupName: string) => `Loaded the version on disk. Yours was kept as ${backupName}.`,
  indexWriteFailed: `Couldn’t update ${TOU_FILENAME}. Your changes are safe in this browser.`,
  diskFull: 'The disk is full.',
  popupBlocked: 'Chrome blocked the new tab. Allow pop-ups for this page, then open the file again.',
  folderOpened: (name: string, files: number) => `Opened ${name} · ${plural(files, 'file')}.`,
  sampleOpened: (name: string) => `Switched to ${name}.`,
} as const
