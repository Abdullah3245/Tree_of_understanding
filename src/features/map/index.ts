// src/features/map/index.ts — the map feature's public surface (PLAN §2). Everything else in this folder is private.
export { MapCanvas, type MapCanvasProps } from '@/features/map/MapCanvas'
export {
  getNodeClientRect,
  openEdgeEditor,
  startConnecting,
  useMapUi,
  type MapUiState,
} from '@/features/map/mapUiStore'
