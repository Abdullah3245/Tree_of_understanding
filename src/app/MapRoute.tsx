// src/app/MapRoute.tsx — /map/:mapId (PLAN §2): `?view=folders` → FoldersScreen, otherwise MapScreen. `?share=` shows
// the privacy area's ShareLinkBanner above the screen (PLAN D13). An unknown map gets an empty state, not a blank page.
import { Network } from 'lucide-react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { FoldersScreen } from '@/features/folders'
import { MapScreen } from '@/features/map/MapScreen'
import { ShareLinkBanner } from '@/features/privacy'
import { useAppStore } from '@/lib/store'

export function MapRoute() {
  const { mapId = '' } = useParams()
  const [params] = useSearchParams()
  const exists = useAppStore((s) => s.index.maps.some((m) => m.id === mapId))
  const folders = params.get('view') === 'folders'
  const shared = params.has('share')

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-route="map" data-view={folders ? 'folders' : 'map'}>
      {shared && (
        <div className="shrink-0 px-6 pt-4">
          <ShareLinkBanner />
        </div>
      )}
      {!exists ? (
        <MissingMap />
      ) : folders ? (
        <FoldersScreen key={mapId} mapId={mapId} />
      ) : (
        <MapScreen key={mapId} mapId={mapId} />
      )}
    </div>
  )
}

function MissingMap() {
  const navigate = useNavigate()
  return (
    <div className="grid flex-1 place-items-center p-10">
      <EmptyState
        size="page"
        icon={Network}
        title="This map no longer exists."
        body="It may have been deleted or reset. Your files on disk are untouched."
        action={<Button onClick={() => navigate('/')}>Go home</Button>}
      />
    </div>
  )
}
