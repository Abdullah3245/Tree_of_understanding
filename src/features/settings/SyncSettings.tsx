// src/features/settings/SyncSettings.tsx — Settings › Sync and sharing (plan 50 §5–§6). Both features are hard-coded on
// purpose: the "This computer only" switch is saved and read by nothing else; share settings are saved per map.
import { useId, useState } from 'react'
import { Info } from 'lucide-react'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { iconByName } from '@/components/ui/icons'
import { Switch } from '@/components/ui/switch'
import type { Id } from '@/lib/model/types'
import { shareSummary } from '@/lib/privacy/share'
import { useAppStore } from '@/lib/store'
import { useMaps } from '@/lib/store/hooks'
import { cn } from '@/lib/utils'
import { SYNC_COPY } from '@/features/privacy/copy'
import { SettingRow } from '@/features/privacy/SettingRow'
import { ShareMapDialog } from '@/features/privacy/ShareMapDialog'

export function SyncSettings() {
  const ids = useId()
  const local = useAppStore((s) => s.prefs.thisComputerOnly)
  const maps = useMaps()
  const [sharing, setSharing] = useState<Id | null>(null)
  const [lastShared, setLastShared] = useState<Id | null>(null)

  return (
    <div>
      <SettingRow
        label={SYNC_COPY.switchLabel}
        htmlFor={`${ids}-local`}
        hint={SYNC_COPY.switchHint}
        hintId={`${ids}-local-hint`}
        control={
          <Switch
            id={`${ids}-local`}
            aria-describedby={`${ids}-local-hint`}
            checked={local}
            onCheckedChange={(on) => useAppStore.getState().setPrefs({ thisComputerOnly: on })}
          />
        }
      >
        {!local && (
          <Banner tone="info" icon={Info} data-sync-notice="">
            {SYNC_COPY.offNotice}
          </Banner>
        )}
      </SettingRow>

      <SettingRow label={SYNC_COPY.sharedTitle} hint={SYNC_COPY.sharedHint}>
        {maps.length === 0 ? (
          <p className="text-sm text-ink-muted">{SYNC_COPY.noMaps}</p>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
            {maps.map((map) => {
              const Icon = iconByName(map.icon)
              const on = !!map.share?.enabled
              return (
                <li key={map.id} className="flex items-center gap-3 px-3 py-2.5" data-map-id={map.id}>
                  <span
                    className={cn(
                      'grid size-8 shrink-0 place-items-center rounded-md',
                      on ? 'bg-blue-100 text-blue-800' : 'bg-mist-100 text-mist-700',
                    )}
                  >
                    <Icon className="size-4" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-ink">{map.name}</p>
                    <p className="truncate text-xs text-ink-muted">{shareSummary(map.share)}</p>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={SYNC_COPY.manageLabel(map.name)}
                    onClick={() => {
                      setLastShared(map.id)
                      setSharing(map.id)
                    }}
                  >
                    {SYNC_COPY.manage}
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </SettingRow>

      {/* Mounted with the last map so the dialog keeps its content while it fades out. */}
      {lastShared && (
        <ShareMapDialog
          mapId={lastShared}
          open={sharing !== null}
          onOpenChange={(open) => {
            if (!open) setSharing(null)
          }}
        />
      )}
    </div>
  )
}
