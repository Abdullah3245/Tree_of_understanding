// src/features/linking/index.ts — public API of the linking feature (PLAN §2, D1).
// RelationshipPopover: mount once in AppShell (inside the router). LinkThread: MapScreen mounts it; a second mount
// anywhere is harmless (only the first instance draws). ConceptPicker: a dialog for linking without a map on screen.
export { RelationshipPopover } from './RelationshipPopover'
export { PANEL_SWITCH_DELAY_MS } from './helpers'
export { LinkThread } from './LinkThread'
export { ConceptPicker, type ConceptPickerProps } from './ConceptPicker'
export { RelationshipChoices } from './RelationshipChoices'
export { resolveLabel, CUSTOM, type Choice } from './relationship'
export { noteLinkOrigin, returnFocusToTrigger, useLinkFx } from './linkFx'
