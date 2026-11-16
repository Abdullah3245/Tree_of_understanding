// src/features/map/controls/MapViewMenu.tsx — the map view menu (plan 30 §9): units one by one, "Collapse all but",
// "Expand all units", "Tidy layout" and the scroll-wheel preference (D11).
import { Settings2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { WithTooltip } from '@/components/ui/tooltip'
import type { Id, WheelMode } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import { useMapConcepts, useMapUnits } from '@/lib/store/hooks'
import { MAP_TEXT } from '@/features/map/strings'

export function MapViewMenu({
  mapId,
  selectedId,
  onTidy,
}: {
  mapId: Id
  selectedId: Id | null
  onTidy(): void
}) {
  const units = useMapUnits(mapId)
  const concepts = useMapConcepts(mapId)
  const wheelMode = useAppStore((s) => s.prefs.wheelMode)
  const selectedUnit = selectedId ? concepts.find((c) => c.id === selectedId)?.unitId : undefined
  const keep = units.find((u) => u.id === selectedUnit) ?? units[0]
  const s = () => useAppStore.getState()

  return (
    <DropdownMenu>
      <WithTooltip label={MAP_TEXT.viewMenu} side="top">
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-[34px] rounded-md text-mist-800 hover:text-ink"
            aria-label={MAP_TEXT.viewMenu}
          >
            <Settings2 aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
      </WithTooltip>
      <DropdownMenuContent side="top" align="start" className="w-64">
        {units.length > 0 && (
          <>
            <DropdownMenuLabel>{MAP_TEXT.units}</DropdownMenuLabel>
            {units.map((u) => (
              <DropdownMenuCheckboxItem
                key={u.id}
                checked={!u.collapsed}
                onSelect={(e) => e.preventDefault()}
                onCheckedChange={(open) => s().setUnitCollapsed(u.id, !open)}
              >
                {u.name}
              </DropdownMenuCheckboxItem>
            ))}
            {keep && (
              <DropdownMenuItem onSelect={() => s().setAllUnitsCollapsed(mapId, true, keep.id)}>
                {MAP_TEXT.collapseAllBut(keep.name)}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onSelect={() => s().setAllUnitsCollapsed(mapId, false)}>
              {MAP_TEXT.expandAll}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuLabel>{MAP_TEXT.layout}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={onTidy} disabled={concepts.length < 2}>
          {MAP_TEXT.tidy}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{MAP_TEXT.wheel}</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={wheelMode}
          onValueChange={(v) => s().setPrefs({ wheelMode: v as WheelMode })}
        >
          <DropdownMenuRadioItem value="auto">{MAP_TEXT.wheelAuto}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="zoom">{MAP_TEXT.wheelZoom}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="pan">{MAP_TEXT.wheelPan}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
