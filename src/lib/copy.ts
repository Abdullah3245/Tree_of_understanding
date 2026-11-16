// src/lib/copy.ts — strings that two or more features show, so every screen says the same thing (plan 10 §12 + the
// shared lines of plan 60 §5–§9). Screen-local headings stay in their components. Voice (plan 60 §9): calm, plain,
// second person, sentence case; "this computer", "Demo mode", "folder", "link"; never "upload" for linking.
// The lock-screen title (D14) is NOT here on purpose: it lives in src/features/privacy/copy.ts so nothing outside the
// privacy feature can render it behind the lock.
export function plural(n: number, one: string, many: string = one + 's'): string {
  return `${n} ${n === 1 ? one : many}`
}
export const TOAST = {
  linked: (conceptName: string, totalConcepts: number) =>
    `Linked to ${conceptName} · one file, ${plural(totalConcepts, 'concept')}`,
  alreadyLinked: 'This file is already connected to that concept.',
  unlinked: 'Connection removed. The original file is unchanged.',
  undone: 'Change undone. Your file is still safe.',
  redone: 'Change restored.',
  filesAdded: (n: number) => `${plural(n, 'file')} added.`,
  mapCreated: 'Your map is ready. Add your first concept.',
  conceptCreated: 'Concept created. Drag it anywhere on your map.',
  conceptsConnected: 'Concepts connected.',
  alreadyConnected: 'These concepts are already connected. Edit their relationship on the map.',
  relationshipUpdated: 'Relationship updated.',
  connectionRemoved: 'Connection removed.',
  workspaceReset: 'Starter workspace restored.',
}
export interface EmptyCopy {
  icon: string // lucide name
  title: string
  body: string
  action?: string
}
export const EMPTY: Record<
  | 'map'
  | 'conceptFiles'
  | 'conceptLinks'
  | 'fileConcepts'
  | 'folders'
  | 'foldersFiltered'
  | 'library'
  | 'quickFind'
  | 'allConnected',
  EmptyCopy
> = {
  map: {
    icon: 'Waypoints',
    title: 'Start with one idea.',
    body: 'Create your first concept, then connect your files.',
    action: 'Add a concept',
  },
  conceptFiles: {
    icon: 'Files',
    title: 'A place for your ideas',
    body: 'Drop a file onto this concept or add one to start connecting.',
    action: 'Add first file',
  },
  conceptLinks: {
    icon: 'GitBranch',
    title: '',
    body: 'Connect this concept to show how it fits into your map.',
  },
  fileConcepts: { icon: 'Link2', title: '', body: 'Add a concept to give this file a place in your map.' },
  folders: {
    icon: 'FolderPlus',
    title: 'Your map starts with an idea.',
    body: 'Create a concept to begin organizing your files.',
    action: 'Add a concept',
  },
  foldersFiltered: {
    icon: 'SearchX',
    title: 'No files match these filters.',
    body: 'Try another search or choose a different file type.',
    action: 'Clear search & filters',
  },
  library: {
    icon: 'SearchX',
    title: 'No files found.',
    body: 'Try another search or remove a filter.',
    action: 'Clear search & filters',
  },
  quickFind: { icon: 'SearchX', title: '', body: 'No matching ideas or files. Try a broader search.' },
  allConnected: {
    icon: 'CheckCircle2',
    title: 'Everything is connected.',
    body: 'Add a file whenever a new idea comes along.',
    action: 'Add files',
  },
}
export const TAGLINE = {
  oneFile: 'One file, many connections. Your originals stay yours.',
  noCopy: 'Linking adds a connection, never a copy.',
  folders: 'One file, many places.',
}

/** The product name, used for the document title, the sidebar wordmark and the home link's accessible name. */
export const APP_NAME = 'Tree of Understanding'

/** The index file the app writes into the student's folder (plan 20 §1). */
export const INDEX_FILE_NAME = 'tree-of-understanding.tou'

/**
 * ProofLine sentences (plan 70 §4): `text` is the sentence, `highlight` an exact substring of it.
 * Shared by the relationship popover, the Folders explainer and the file panel footer.
 */
export const PROOF = {
  noCopy: { text: 'Linking adds a connection, never a copy.', highlight: 'never a copy.' },
  folders: {
    text: 'Linked files appear under every connected concept. Your original is never duplicated.',
    highlight: 'never duplicated.',
  },
  linkedCount: (n: number) => ({
    text: `One file, now in ${plural(n, 'concept')}. No copies created.`,
    highlight: 'No copies created.',
  }),
} as const

/** Link mode and the relationship popover (map, file panel, Folders, Home and Library all start linking). */
export const LINKING = {
  bannerTitle: 'Choose a concept',
  bannerBody: (fileName: string) => `Link ${fileName} without making a copy.`,
  hint: 'Select a target concept · Esc to cancel',
  popoverTitle: (conceptName: string) => `Link to ${conceptName}`,
  popoverLede: 'A small label makes a meaningful connection. How does this file relate?',
  connectingTo: (conceptName: string) => `Connecting to ${conceptName}`,
  customLabel: 'Custom label',
  customPlaceholder: 'e.g. extends the idea of',
  submit: 'Create connection',
  cancel: 'Cancel',
  startButton: 'Link to another concept',
  dropOnConcept: 'Drop the file onto a concept to link it.',
} as const

/** Save state (status bar, Lab, Settings › Data). */
export const SAVE_STATE = {
  saved: 'All changes saved on this computer',
  saving: 'Saving…',
  localOnly: 'Saved in this browser · reconnect to update the folder',
  error: `Couldn't save ${INDEX_FILE_NAME}`,
  retry: 'Retry',
} as const

/** Workspace connection banners (shell) and the matching Settings › Data lines. */
export const CONNECTION = {
  needsPermission: (name: string) =>
    `Reconnect ${name} to see changes on disk. You're viewing the last saved copy.`,
  /** Shown with the Reconnect action: the Chrome choice that makes access last beyond this browser session. */
  allowEveryVisit:
    'In Chrome’s prompt, choose “Allow on every visit” so you don’t have to reconnect next time.',
  denied: (name: string) => `Access to ${name} was not allowed.`,
  missing: (name: string) => `${name} was moved or renamed.`,
  readOnly: 'Open in another tab — read-only here.',
  truncated: 'Showing the first 20,000 files.',
  sample:
    "You're exploring a sample workspace. Open a folder to map your own course files. They stay on this computer.",
  reconnect: 'Reconnect',
  tryAgain: 'Try again',
  chooseAgain: 'Choose folder again',
  openFolder: 'Open a folder',
} as const

/** Greetings (Home lede, lock screen). Demo mode greets "Demo Student" (D14). */
export const GREETING = {
  welcome: (name: string) => `Welcome back, ${name}.`,
  homeLede: (name: string) => `Welcome back, ${name}. Pick up a thought and see where it leads.`,
} as const

/** Search entry points (topbar trigger, palette, Library field). */
export const SEARCH = {
  placeholder: 'Search concepts & files',
  label: 'Search concepts and files',
  filtersButton: 'Open search filters',
} as const

/** Undo / redo controls (topbar, toast, keyboard settings). */
export const HISTORY = {
  undo: 'Undo',
  redo: 'Redo',
  undoShortcut: 'mod+z',
  redoShortcut: 'shift+mod+z',
} as const
