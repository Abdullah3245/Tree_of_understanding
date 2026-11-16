// src/features/map/popovers/RelationSentence.tsx — an edge read as a sentence: the concept the label describes, the
// label itself as a small pill, then its broader concept. Matches edgeSentence() word for word.
export function RelationSentence({ from, to, label }: { from: string; to: string; label: string }) {
  return (
    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-ink" aria-live="polite">
      <span className="font-bold">{to}</span>
      <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs text-blue-800">
        {label}
      </span>
      <span className="font-bold">{from}</span>
    </p>
  )
}
