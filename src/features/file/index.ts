// src/features/file/index.ts — PLAN §2 exports of the file area (W2): the file panel shared by the map, Folders and
// Library, and the preview hook it is built on.
export { FilePanel, type FilePanelProps } from './FilePanel'
export { useFilePreview, previewBlocks, type PreviewState, type PreviewDeps } from './preview'
