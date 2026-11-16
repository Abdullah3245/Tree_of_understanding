// src/features/search/index.ts — the search area's UI (PLAN §2). Hooks are re-exported from lib/search so screens
// import everything search-related from one place.
export {
  CommandPalette,
  type CommandPaletteProps,
  type PaletteCommand,
} from '@/features/search/CommandPalette'
export { LibrarySearchBar, type LibrarySearchBarProps } from '@/features/search/LibrarySearchBar'
export { FilterPopover, type FilterPopoverProps } from '@/features/search/FilterPopover'
export { FilterChips, type FilterChipsProps } from '@/features/search/FilterChips'
export { SearchLabPanel } from '@/features/search/SearchLabPanel'
export { Highlight, type HighlightProps } from '@/features/search/Highlight'
export { ResultSnippet, type ResultSnippetProps } from '@/features/search/ResultSnippet'
export { SuggestionChip, type SuggestionChipProps } from '@/features/search/SuggestionChip'
export { useResolvedSuggestion, type ResolvedSuggestion } from '@/features/search/useResolvedSuggestion'
export {
  useSearch,
  useQuickFind,
  useSuggestion,
  useSearchStatus,
  type QuickFindItem,
  type SearchResults,
  type FileHit,
  type ConceptHit,
  type SearchScope,
} from '@/lib/search'
