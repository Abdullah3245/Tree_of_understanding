// src/features/map/strings.ts — every sentence the map says. Shared strings (TOAST, LINKING, EMPTY) come from
// @/lib/copy; the accessible names fixed by PLAN D7 are kept here verbatim so tests and code read one source.
import { plural } from '@/lib/copy'

export const MAP_TEXT = {
  eyebrow: 'Knowledge map',
  caption: (concepts: number, files: number) => `${plural(concepts, 'concept')} · ${plural(files, 'file')}`,

  /* D7 toolbar, always visible */
  cluster: 'Cluster concepts',
  connect: 'Connect',
  connectTip: 'Connect two concepts',
  addConcept: 'Add concept',
  share: 'Share',
  shareTip: 'Share this map',

  /* D7 zoom and focus controls */
  zoomGroup: 'Zoom',
  zoomOut: 'Zoom out',
  zoomIn: 'Zoom in',
  resetZoom: 'Reset zoom',
  fit: 'Fit whole map',
  focusToggle: 'Toggle focus mode',
  focusLabel: 'Focus',
  focusDepth: 'Focus depth',
  depthOptions: [
    { value: '1', label: '1 hop' },
    { value: '2', label: '2 hops' },
    { value: 'all', label: 'Whole map' },
  ] as const,
  viewMenu: 'Map view options',

  /* D7 node and edge names */
  focusNode: (name: string) => `Focus ${name}`,
  linkNode: (name: string) => `Link file to ${name}`,
  alreadyLinkedNode: (name: string) => `${name}, already linked`,
  connectFirst: (name: string) => `Connect from ${name}`,
  connectSecond: (name: string) => `Connect to ${name}`,
  nodeDescription: (files: number, degree: number) =>
    `${plural(files, 'file')}, ${plural(degree, 'connection')}`,
  editEdge: (sentence: string) => `Edit relationship: ${sentence}`,
  expandAgg: (label: string) => `${label}. Expand the cluster to see them`,
  bubble: (name: string, concepts: number, files: number) =>
    `${name}: ${plural(concepts, 'concept')}, ${plural(files, 'file')}, collapsed. Press Enter to expand.`,
  bubbleSub: (concepts: number, files: number) => `${plural(concepts, 'concept')} · ${plural(files, 'file')}`,

  /* svg semantics */
  svgLabel: (map: string) => `${map} concept map`,
  roleDescription: 'concept map',
  help: (concepts: number, edges: number) =>
    `${plural(concepts, 'concept')} and ${plural(edges, 'connection')}. Arrow keys move between concepts, Enter selects, ` +
    'Shift and arrow keys move a concept, plus and minus zoom, 0 fits the map. ' +
    'The Folders view lists the same concepts as a tree.',

  /* hint (bottom right) */
  hint: 'Drag to arrange · Double-click to add',
  connectHint: 'Click a concept, or press Tab and Enter · Esc to cancel',

  /* mode banner */
  connectTitleFirst: 'Choose the first concept',
  connectTitleSecond: 'Choose the second concept',
  connectBodyFirst: 'Pick where the connection starts.',
  connectBody: (name: string) => `Connect ${name} to another concept.`,
  linkBodyMany: (n: number) => `Link ${n} files without making a copy.`,
  cancel: 'Cancel',

  /* name editor */
  namePlaceholder: 'Name this concept',
  nameLabel: 'Concept name',
  renameLabel: (name: string) => `Rename ${name}`,
  connectNew: (name: string) => `Connect to ${name}`,

  /* edge editor + connect popover (D7 titles and buttons) */
  edgeTitle: 'Edit relationship',
  reverse: 'Reverse direction',
  remove: 'Remove connection',
  save: 'Save relationship',
  relationship: 'Relationship',
  customLabel: 'Custom label',
  customPlaceholder: 'e.g. extends the idea of',
  connectTitle: 'Connect concepts',
  swap: 'Swap direction',
  createConnection: 'Create connection',

  /* view menu */
  units: 'Units',
  collapseAllBut: (name: string) => `Collapse all but ${name}`,
  expandAll: 'Expand all units',
  layout: 'Layout',
  tidy: 'Tidy layout',
  wheel: 'Scroll wheel',
  wheelAuto: 'Automatic',
  wheelZoom: 'Zoom',
  wheelPan: 'Pan',

  /* toasts and live region */
  grouped: (n: number) => `Grouped the map into ${plural(n, 'cluster')}.`,
  smallEnough: 'This map is small enough already.',
  tidied: 'Map tidied.',
  groupBranches: 'Group branches',
  foldersCannotLink: "Folders can't be linked. Drop files instead.",
  selected: (name: string, related: number) =>
    `${name} selected. ${plural(related, 'related concept')} ${related === 1 ? 'stays' : 'stay'} in focus.`,
  cleared: 'Selection cleared.',
  depth: (label: string) => `Focus depth: ${label}.`,
  focusOn: 'Focus mode on. Unrelated concepts fade when you select one.',
  focusOff: 'Focus mode off. Nothing fades.',
  moved: (name: string) => `Moved ${name}.`,
  expanded: (name: string) => `${name} expanded.`,
  collapsed: 'Concepts clustered.',
  linkModeOn: 'Link mode. Choose a concept for the file.',
  connectPicked: (name: string) => `${name} chosen. Now choose the second concept.`,
} as const
