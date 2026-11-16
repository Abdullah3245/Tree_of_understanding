import { ChevronRight, Clock3 } from 'lucide-react'
import { motion } from 'motion/react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { FileIcon } from '@/components/ui/file-icon'
import { fileHref, placeLine } from '@/features/home/fileHref'
import { listItem } from '@/lib/motion'
import { actions, useRecentFiles, useView } from '@/lib/store/hooks'

export const HOME_RECENT_LIMIT = 4

export interface RecentListProps {
  animate?: boolean
}

/** "Recently opened" (plan 60 §6.1): the last 4 files that are still visible (Demo mode skips private ones and refills). */
export function RecentList({ animate = false }: RecentListProps) {
  const recent = useRecentFiles(HOME_RECENT_LIMIT)
  const view = useView()

  return (
    <section aria-labelledby="home-recent" className="min-w-0">
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 id="home-recent" className="font-display text-2xl text-ink">
            Recently opened
          </h2>
          <p className="mt-1 text-sm text-ink-muted">Pick up where you left off.</p>
        </div>
        {recent.length > 0 && (
          <Button asChild variant="link" className="mb-0.5 shrink-0">
            <Link to="/library/recent">View history</Link>
          </Button>
        )}
      </div>

      <div className="mt-4 overflow-hidden rounded-lg border border-line bg-surface shadow-xs">
        {recent.length === 0 ? (
          <EmptyState icon={Clock3} body="Files you open appear here." />
        ) : (
          <ul className="divide-y divide-line">
            {recent.map((file, i) => (
              <motion.li key={file.path} {...(animate ? listItem(i + 2) : {})}>
                <Link
                  to={fileHref(file, view, 'recent')}
                  onClick={() => actions().recordOpened(file.path)}
                  aria-label={`Open ${file.name}`}
                  className="group/recent flex h-16 items-center gap-3 px-4 outline-hidden transition-colors hover:bg-mist-100 focus-visible:bg-mist-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus focus-visible:outline-solid"
                >
                  <FileIcon kind={file.kind} size={32} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-bold text-ink">{file.name}</span>
                    <span className="truncate text-xs text-ink-muted">{placeLine(file, view)}</span>
                  </span>
                  <ChevronRight
                    className="size-4 shrink-0 text-mist-600 transition-[translate,color] duration-180 group-hover/recent:translate-x-0.5 group-hover/recent:text-blue-600 motion-reduce:group-hover/recent:translate-none"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </Link>
              </motion.li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
