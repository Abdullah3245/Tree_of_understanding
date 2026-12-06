// src/features/privacy/copy.ts — every string the privacy feature and Settings show (plan 50, PLAN D13/D14).
// The lock-screen title lives here, not in @/lib/copy, so nothing outside this feature can render it behind the lock.
// Voice (plan 60 §9): calm, plain, second person, sentence case; "this computer", "Demo mode", "folder", "link".
import { APP_NAME, HISTORY, INDEX_FILE_NAME, plural } from '@/lib/copy'
import { shortcutLabel } from '@/lib/platform'

/** ⌘⇧L on macOS, Ctrl+Shift+L elsewhere (D14: never ⌘L). */
export const LOCK_SHORTCUT = 'mod+shift+l'

/** "0:30", "14:59" — the lock-out countdown. */
export function formatWait(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

export const LOCK_COPY = {
  /** D14: the heading AND the dialog's accessible name. */
  title: 'This workspace is locked.',
  documentTitle: `Locked · ${APP_NAME}`,
  prompt: 'Enter your 4-digit passcode.',
  wrong: (attemptsLeft: number) =>
    attemptsLeft > 0
      ? `That passcode isn’t right. ${plural(attemptsLeft, 'try', 'tries')} left before a short wait.`
      : 'Wrong passcode.',
  wait: (remaining: string) => `Too many tries. Try again in ${remaining}.`,
  /** Read out once when the wait starts; the ticking countdown itself is not a live region. */
  waitAnnouncement: 'Too many tries. The passcode boxes open again after a short wait.',
  forgot: 'Forgot passcode?',
  footer: 'Files stay on this computer.',
  needsPasscode: 'Set a passcode first.',
} as const

export const ERASE_COPY = {
  title: 'Erase this browser’s copy?',
  body: `This removes the passcode, settings and cached maps from this browser. Your files and ${INDEX_FILE_NAME} in your folder are not touched: open the folder again to get your maps and links back. Edits to the sample workspace are lost.`,
  cancel: 'Cancel',
  confirm: 'Erase and restart',
  button: 'Erase this browser’s copy',
} as const

export const PASSCODE_COPY = {
  digit: (n: number) => `Digit ${n} of 4`,
  steps: {
    current: 'Current passcode',
    choose: 'Choose a 4-digit passcode',
    newCode: 'New passcode',
    confirm: 'Enter it again',
  },
  hint: 'Avoid 1234 or a birthday.',
  mismatch: 'Those didn’t match. Start again.',
  unsupported: 'Passcodes need a secure page (https or localhost).',
  step: (n: number, of: number) => `Step ${n} of ${of}`,
  cancel: 'Cancel',
  failed: 'Couldn’t save the passcode. Try again.',
  set: {
    title: 'Set a passcode',
    description: 'You’ll enter it to open the app whenever it locks.',
    next: 'Continue',
    submit: 'Save passcode',
    alreadySet: 'A passcode is already set on this computer. Close this and choose Change.',
    done: () => `Passcode set. Press ${shortcutLabel(LOCK_SHORTCUT)} to lock.`,
  },
  change: {
    title: 'Change passcode',
    description: 'Enter the passcode you use now, then choose a new one.',
    next: 'Continue',
    submit: 'Save passcode',
    done: 'Passcode changed.',
  },
  remove: {
    title: 'Remove passcode',
    description: 'Enter your passcode to remove it. The app will no longer lock.',
    submit: 'Remove passcode',
    done: 'Passcode removed. The app will no longer lock.',
  },
  leaveDemo: {
    title: 'Turn Demo mode off',
    description: 'Enter your passcode to show private files.',
    submit: 'Show private files',
  },
} as const

export const DEMO_COPY = {
  switchLabel: 'Demo mode',
  switchHint:
    'Hide private files on every screen, blur personal-note previews and show “Demo Student” instead of your name.',
  summary: (privateCount: number, noteCount: number) =>
    `${plural(privateCount, 'private file')} · ${plural(noteCount, 'personal note')}`,
  privateTitle: 'Private files',
  privateEmpty: 'Nothing is marked private yet. Mark a file private from its panel or from the Library.',
  unmark: 'Unmark',
  unmarkLabel: (name: string) => `Unmark ${name} as private`,
  notesMarkedTitle: (n: number) => `Personal notes (${n})`,
  notesMarkedHint: 'Their previews blur while Demo mode is on.',
  notesMarkedEmpty: 'No file is marked as a personal note yet.',
  unmarkNoteLabel: (name: string) => `Unmark ${name} as a personal note`,
  notesTitle: (n: number) => `Might also be personal (${n})`,
  notesHint: 'Mark them so their previews blur in Demo mode. Nothing is marked until you choose.',
  markNote: 'Mark as note',
  markNoteLabel: (name: string) => `Mark ${name} as a personal note`,
  markAll: 'Mark all',
  hiddenWhileOn: 'The list of private files stays hidden while Demo mode is on.',
  notice:
    'Turning Demo mode on also clears Undo, so nothing hidden can come back by accident. Demo mode changes what is shown; it is not encryption.',
  cardTitleOn: 'Demo mode is on',
  cardTitleOff: 'Demo mode is off',
  cardOn: 'Private files are hidden',
  cardOff: 'Files stay on this computer',
  cardLink: 'Demo mode settings',
  privateToggle: 'Private',
  privateToggleHint: 'Hidden on every screen in Demo mode.',
  noteToggle: 'Personal note',
  noteToggleHint: 'Preview blurred in Demo mode.',
  blurredLabel: 'Personal note. The preview is hidden in Demo mode.',
  blurredCaption: 'Preview hidden in Demo mode',
  hiddenTooltip: 'Hidden in Demo mode',
} as const

export const LOCK_SETTINGS_COPY = {
  statusNone: 'No passcode',
  statusSet: 'Passcode set',
  statusNoneHint: 'Anyone at this computer can open the app.',
  statusSetHint: 'The app asks for it after it locks.',
  setButton: 'Set passcode',
  changeButton: 'Change',
  removeButton: 'Remove',
  lockNow: 'Lock now',
  lockNowHint: 'Lock the app in every tab right away.',
  autoLock: 'Lock automatically after',
  autoLockHint: 'Counted from your last click, key press or scroll.',
  autoLockOptions: [
    { value: 1, label: '1 minute' },
    { value: 5, label: '5 minutes' },
    { value: 15, label: '15 minutes' },
    { value: 30, label: '30 minutes' },
    { value: 0, label: 'Never' },
  ] as const,
  storage:
    'Your passcode is stored only as a salted hash (PBKDF2-SHA-256, 600,000 rounds) in this browser. After 5 wrong tries the lock screen waits 30 seconds, then longer each time.',
  scope:
    'The lock screen keeps people at this computer out of the app. It does not encrypt your files: anyone who opens your folder in Finder or File Explorer can still read them.',
} as const

export const NETWORK_COPY = {
  intro:
    'Tree of Understanding never sends your files or their names anywhere. The only outside requests load two fonts from Google Fonts; in the built app the browser itself refuses every other address.',
  summary: (total: number, app: number, fonts: number, other: number) =>
    `Since this page opened: ${plural(total, 'request')} · ${plural(app, 'app file')} · ${fonts} Google Fonts · ${other} anywhere else.`,
  ok: 'No file names left this computer',
  attention: (n: number) => `${n} need${n === 1 ? 's' : ''} a look`,
  hostsCaption: 'Requests by host',
  host: 'Host',
  kind: 'Kind',
  requests: 'Requests',
  kindLabel: { app: 'This app', fonts: 'Google Fonts', local: 'On this computer', other: 'Somewhere else' },
  localHost: 'blob: and data: URLs',
  showAll: 'Show every request',
  hideAll: 'Hide the request list',
  listCaption: (shown: number, total: number) =>
    shown < total ? `The first ${shown} of ${total} requests` : `All ${plural(total, 'request')}`,
  time: 'Time',
  initiator: 'Started by',
  url: 'Address',
  /** Shown instead of an address that carries a workspace file name (the panel never prints those names). */
  addressHidden: 'Address hidden: it contains a file name',
  refresh: 'Refresh',
  empty: 'This browser doesn’t report its requests, so there is nothing to list.',
  blockedTitle: (n: number) => `${plural(n, 'request')} refused by the browser`,
  blockedHint:
    'The page tried to reach these addresses and the Content-Security-Policy stopped it before anything was sent.',
  leaksTitle: (n: number) => `${plural(n, 'request')} carried a file name`,
  unexpectedTitle: (n: number) => `${plural(n, 'request')} reached another address`,
  devNote: 'Development server: the browser policy is only in the built app.',
  namesChecked: (n: number) => `Checked against the names of ${plural(n, 'file')} in this workspace.`,
  probe: 'Try to reach example.com',
  probeRefused: 'Refused: the browser blocked the request.',
  probeSent: 'The request was sent. The browser policy is not active here.',
} as const

export const SYNC_COPY = {
  switchLabel: 'This computer only',
  switchHint: `Your maps and links stay in ${INDEX_FILE_NAME} and this browser.`,
  offNotice:
    'Account sync isn’t part of this version. The setting is saved, but nothing is uploaded and nothing changes.',
  sharedTitle: 'Shared maps',
  sharedHint: 'Share settings are saved with each map. No server receives them.',
  manage: 'Manage',
  manageLabel: (name: string) => `Manage sharing for ${name}`,
  noMaps: 'There are no maps yet.',
  statusOn: 'Demo mode on',
  statusLocal: 'This computer only',
  statusSync: 'Sync preview · not connected',
} as const

export const SHARE_COPY = {
  title: (name: string) => `Share ${name}`,
  description: 'Choose who the link is for. The link opens this map in this browser.',
  enable: 'Share this map',
  enableHint: 'Creates a link you can copy.',
  audience: 'Who can open it',
  audienceLink: 'Anyone with the link',
  audienceLinkHint: 'No sign-in needed.',
  audienceClass: 'My class',
  audienceClassHint: 'Only people in your course.',
  canEdit: 'Can edit',
  canEditHint: 'Let people move concepts and add links.',
  linkLabel: 'Link',
  copy: 'Copy link',
  copied: 'Link copied.',
  copyRefused: (keys: string) => `Press ${keys} to copy.`,
  notice:
    'Sharing is a preview. Your settings are saved and the link copies, but no server receives it, so the link opens this map only in this browser.',
  done: 'Done',
  missing: 'This map no longer exists.',
  banner: {
    ok: 'Opened from a share link. This map is already on this computer.',
    off: 'Sharing is turned off for this map.',
    stale: 'This share link is out of date.',
    notHere:
      'This shared map isn’t on this computer. Share links only work in the browser that made them — there is no server.',
    dismiss: 'Dismiss share link message',
  },
} as const

export const SETTINGS_COPY = {
  title: 'Settings',
  lede: 'Everything on this page stays on this computer.',
  navLabel: 'Settings sections',
  profile: {
    nav: 'Your workspace',
    heading: 'Your workspace',
    nameLabel: 'Your name',
    nameHint: 'Shown on Home and in the sidebar.',
    demoHint: 'Turn Demo mode off to change your name.',
    scope: 'Student workspace · this computer only',
    source: (name: string, kind: 'sample' | 'folder') => {
      const label = kind === 'sample' ? 'Sample workspace' : 'Folder on this computer'
      return name === label ? label : `${name} · ${label}`
    },
    saved: 'Name saved.',
  },
  appearance: {
    nav: 'Appearance',
    heading: 'Appearance',
    lede: 'Light or dark. Saved in this browser only.',
    label: 'Theme',
    light: 'Light',
    dark: 'Dark',
    system: 'Match system',
    systemHint: (resolved: 'light' | 'dark') => `Following your computer's setting: ${resolved} right now.`,
    fixedHint: 'The app stays in this theme whatever your computer is set to.',
    /** The one-click switch in the sidebar and the command palette ("Match system" stays here in Settings). */
    darkMode: 'Dark mode',
    toDark: 'Switch to dark mode',
    toLight: 'Switch to light mode',
  },
  workspace: {
    nav: 'Folder',
    heading: 'Folder',
    lede: 'Where your course files are read from.',
    sample: 'Sample workspace',
    folder: 'Folder on this computer',
    files: (n: number, read: string | null) => `${plural(n, 'file')}${read ? ` · last read ${read}` : ''}`,
    rescan: 'Read folder again',
    openFolder: 'Open a folder…',
    openOther: 'Open a different folder…',
    useSample: 'Use the sample workspace',
    unsupported:
      'Opening a folder needs desktop Chrome or Edge. You can keep exploring the sample workspace.',
    readOnly: 'Open in another tab — read-only here.',
    openFailed: 'Couldn’t open that workspace. Try again.',
    connection: {
      connected: 'Connected',
      'needs-permission': 'Needs permission',
      denied: 'Access not allowed',
      missing: 'Folder moved or renamed',
    },
  },
  demo: { nav: 'Demo mode', heading: 'Demo mode', lede: 'Present your maps without showing personal files.' },
  lock: { nav: 'Lock screen', heading: 'Lock screen', lede: 'Keep the app closed while you step away.' },
  network: {
    nav: 'Network',
    heading: 'Network',
    lede: 'What this page has requested, measured in this browser.',
  },
  sync: {
    nav: 'Sync and sharing',
    heading: 'Sync and sharing',
    lede: 'Where your maps live, and who can see them.',
  },
  data: {
    nav: 'This browser’s data',
    heading: 'This browser’s data',
    lede: 'Start over without touching the files in your folder.',
    saveState: 'Save status',
    reset: 'Reset workspace',
    resetHint: 'Bring back the starter maps and connections. You can undo it.',
    resetTitle: 'Start fresh?',
    resetBody: 'Reset the maps and connections to the starter workspace. Files on disk are not touched.',
    eraseHint: 'Remove the passcode, settings and cached maps from this browser, then restart.',
  },
  keyboard: {
    nav: 'Keyboard',
    heading: 'Keyboard shortcuts',
    lede: 'Shortcuts work anywhere in the app unless a text field has focus.',
    everywhere: 'Everywhere',
    map: 'On the map',
    action: 'Action',
    keys: 'Keys',
  },
} as const

export const SHORTCUTS: Readonly<
  Record<'everywhere' | 'map', ReadonlyArray<{ label: string; keys: string[] }>>
> = {
  everywhere: [
    { label: 'Search concepts and files', keys: ['mod+k'] },
    // The same constants the topbar and toast use, so every place shows one key order for each shortcut.
    { label: 'Undo', keys: [HISTORY.undoShortcut] },
    { label: 'Redo', keys: [HISTORY.redoShortcut] },
    { label: 'Lock now', keys: [LOCK_SHORTCUT] },
    { label: 'Open settings', keys: ['mod+,'] },
    { label: 'Show or hide the sidebar', keys: ['mod+\\'] },
    { label: 'Open the guide', keys: ['?'] },
    { label: 'Close a dialog or cancel linking', keys: ['esc'] },
  ],
  map: [
    { label: 'Move between concepts', keys: ['up', 'down', 'left', 'right'] },
    { label: 'Select a concept', keys: ['enter'] },
    { label: 'Move a concept', keys: ['shift+up', 'shift+down', 'shift+left', 'shift+right'] },
    { label: 'Rename a concept', keys: ['f2'] },
    { label: 'New concept', keys: ['n'] },
    { label: 'Connect from the focused concept', keys: ['c'] },
    { label: 'Delete a concept or connection', keys: ['delete'] },
    { label: 'Zoom in or out', keys: ['plus', 'minus'] },
    { label: 'Fit the map', keys: ['0'] },
    { label: 'Zoom to 100 %', keys: ['1'] },
  ],
}

/** "Lock with password…" for one file. An in-app lock: every line says so, none promises encryption. */
export const FILE_LOCK_COPY = {
  scope: 'Locks the file inside Tree of Understanding. The file on your computer is not changed.',
  password: 'Password',
  confirm: 'Enter it again',
  hint: 'At least 4 characters.',
  show: 'Show password',
  tooShort: 'Use at least 4 characters.',
  mismatch: 'The two passwords don’t match.',
  empty: 'Enter the file’s password.',
  wrong: (attemptsLeft: number) =>
    attemptsLeft > 0
      ? `That password isn’t right. ${plural(attemptsLeft, 'try', 'tries')} left before a short wait.`
      : 'That password isn’t right.',
  waitAnnouncement: 'Too many tries. The password field opens again after a short wait.',
  unsupported: 'Password locks need a secure page (https or localhost).',
  failed: 'Couldn’t save the lock. Try again.',
  cancel: 'Cancel',
  back: 'Back',
  forgot: 'Forgot password?',
  lock: {
    title: 'Lock with a password',
    description: (name: string) => `Ask for a password before ${name} shows its preview here.`,
    submit: 'Lock file',
  },
  unlock: {
    title: 'Unlock file',
    description: (name: string) =>
      `Enter the password for ${name}. It stays unlocked in this tab until you reload or lock the app.`,
    submit: 'Unlock',
  },
  remove: {
    title: 'Remove lock',
    description: (name: string) => `Enter the password for ${name} to remove its lock. You can undo this.`,
    submit: 'Remove lock',
  },
  forgotFlow: {
    title: 'Forgot the password?',
    body: 'The file itself is untouched on disk: you can still open it from your folder in Finder or File Explorer. Here you can remove the lock without its password.',
    withPasscode: 'Enter your workspace passcode to remove the lock.',
    passcodeLabel: 'Workspace passcode',
    withoutPasscode:
      'No workspace passcode is set, so anyone at this computer can remove a lock this way. Set one in Settings › Lock screen to protect this step.',
    submit: 'Remove lock',
    wrongPasscode: (attemptsLeft: number) =>
      attemptsLeft > 0
        ? `That passcode isn’t right. ${plural(attemptsLeft, 'try', 'tries')} left before a short wait.`
        : 'Wrong passcode.',
  },
  panel: {
    label: 'Password lock',
    hintNone: 'Ask for a password before the preview shows here.',
    hintLocked: 'Locked. The file on your computer is not changed.',
    hintOpen: 'Unlocked in this tab until you reload or lock the app.',
    lockButton: 'Lock with password…',
    unlockButton: 'Unlock…',
    removeButton: 'Remove lock…',
    lockAgain: 'Lock again',
    badgeLocked: 'Locked',
    badgeOpen: 'Unlocked',
  },
  preview: {
    title: 'Locked with a password',
    body: 'Its preview and text stay hidden until you unlock it. The file on your computer is not changed.',
    unlock: 'Unlock',
  },
  openLocked: 'Locked: unlock it first',
  announce: {
    locked: 'File locked.',
    unlocked: 'File unlocked in this tab.',
    removed: 'Lock removed.',
  },
  rowMenu: (name: string) => `More actions for ${name}`,
  settings: {
    label: 'Locked files',
    none: 'No file is locked with a password. Lock one from its panel or from the Library.',
    summary: (locked: number, open: number) =>
      `${plural(locked, 'file')} locked with a password${open ? `, ${open} unlocked in this tab` : ''}.`,
    lockAll: 'Lock all again',
    lockedAll: (n: number) => `Locked ${plural(n, 'file')} again.`,
  },
} as const
