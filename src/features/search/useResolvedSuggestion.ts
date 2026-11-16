import type { Concept, ConceptMap, FilePath } from '@/lib/model/types'
import { useSuggestion, type Suggestion } from '@/lib/search'
import { useView } from '@/lib/store/hooks'

export interface ResolvedSuggestion {
  status: 'pending' | 'ready' | 'none'
  suggestion: Suggestion | null
  /** The suggested concept when the evidence passed a threshold. */
  concept: Concept | null
  map: ConceptMap | null
  strength: Suggestion['strength'] | null
}

/** useSuggestion plus the concept and map it names (null when "no clear match"). */
export function useResolvedSuggestion(path: FilePath): ResolvedSuggestion {
  const view = useView()
  const { status, suggestion } = useSuggestion(path)
  const top = status === 'ready' && suggestion?.top && suggestion.strength !== 'none' ? suggestion.top : null
  const concept = top ? (view.conceptById.get(top.conceptId) ?? null) : null
  const map = concept ? (view.mapById.get(concept.mapId) ?? null) : null
  return { status, suggestion, concept, map, strength: concept ? suggestion!.strength : null }
}
