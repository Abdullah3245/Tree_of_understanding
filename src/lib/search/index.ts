// src/lib/search/index.ts — the public API of the search area (plan 40 §8).
export {
  parseQuery,
  setFilter,
  toggleFilter,
  removeFilter,
  clearFilters,
  filterValues,
  formatFilter,
  freeText,
  type ParsedQuery,
  type FilterToken,
  type FilterKey,
} from '@/lib/search/query'
export {
  resolveFilters,
  matchesFilters,
  filterChips,
  relationOptions,
  KIND_OPTIONS,
  MODIFIED_OPTIONS,
  parseDateValue,
  type FilterChip,
} from '@/lib/search/filters'
export {
  runSearch,
  type SearchResults,
  type FileHit,
  type ConceptHit,
  type SearchScope,
} from '@/lib/search/run'
export { highlightRanges, makeSnippet, type Snippet, type Range } from '@/lib/search/snippet'
export { searchService, startSearch } from '@/lib/search/instance'
export { createSearchService, type SearchService, type SearchDeps } from '@/lib/search/service'
export { useSearchStore, type SearchStatus, type SearchPhase } from '@/lib/search/store'
export {
  useSearch,
  useQuickFind,
  useSuggestion,
  useSearchStatus,
  markSearchInput,
  getLatencyStats,
  type QuickFindItem,
} from '@/lib/search/hooks'
export { fileHref, conceptHref } from '@/lib/search/href'
export { labSearch, labIndexStatus, labReindex, labSuggest } from '@/lib/search/lab'
export type { Suggestion, SuggestionCandidate } from '@/lib/search/suggest'
