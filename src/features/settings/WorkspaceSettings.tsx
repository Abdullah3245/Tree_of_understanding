// src/features/settings/WorkspaceSettings.tsx — Settings › Folder (plan 60 §6.7 "Workspace"): where the files come from,
// how many there are, and the three ways to change it. Folder pickers run inside the click (File System Access rule).
import { useState } from 'react'
import { Boxes, Eye, FolderOpen, RefreshCw } from 'lucide-react'
import { Banner } from '@/components/ui/banner'
import { Button } from '@/components/ui/button'
import { shell } from '@/app/shellStore'
import { workspaceLabel } from '@/app/workspaceLabel'
import { isFolderAccessSupported } from '@/lib/fs/folderProvider'
import { formatRelative } from '@/lib/format'
import { workspace } from '@/lib/persist'
import { selectView, useAppStore } from '@/lib/store'
import { cn } from '@/lib/utils'
import { SETTINGS_COPY } from '@/features/privacy/copy'
import { SettingRow } from '@/features/privacy/SettingRow'

const COPY = SETTINGS_COPY.workspace

export function WorkspaceSettings() {
  const source = useAppStore((s) => s.source)
  // The count every other surface shows: files on disk that screens can show (Demo mode leaves private ones out).
  const fileCount = useAppStore((s) => selectView(s).files.reduce((n, f) => (f.missing ? n : n + 1), 0))
  const scannedAt = useAppStore((s) => s.scan.scannedAt)
  const scanning = useAppStore((s) => s.scan.status === 'scanning')
  const connection = useAppStore((s) => s.connection)
  const readOnly = useAppStore((s) => s.readOnly)
  const [busy, setBusy] = useState<'sample' | null>(null)
  const supported = isFolderAccessSupported()
  const isFolder = source.kind === 'folder'
  const Icon = isFolder ? FolderOpen : Boxes

  const run = async (kind: 'sample', work: () => Promise<unknown>) => {
    setBusy(kind)
    try {
      await work()
    } catch {
      useAppStore.getState().pushToast({ kind: 'error', message: COPY.openFailed })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div>
      <SettingRow
        label={
          <span className="inline-flex items-center gap-2">
            <Icon className="size-4 text-blue-600" strokeWidth={1.75} aria-hidden="true" />
            {workspaceLabel(source.name)}
          </span>
        }
        hint={
          <>
            {(isFolder ? COPY.folder : COPY.sample) !== workspaceLabel(source.name) &&
              `${isFolder ? COPY.folder : COPY.sample} · `}
            <span className="tabular-nums">
              {COPY.files(fileCount, scannedAt ? formatRelative(scannedAt) : null)}
            </span>
          </>
        }
        control={
          isFolder && (
            <span
              data-connection={connection}
              className={cn(
                'inline-flex h-6 items-center rounded-full border px-2.5 text-xs font-bold',
                connection === 'connected'
                  ? 'border-success-line bg-success-soft text-success'
                  : 'border-warning-line bg-warning-soft text-warning',
              )}
            >
              {COPY.connection[connection]}
            </span>
          )
        }
      >
        <div className="flex flex-wrap gap-2">
          {isFolder && (
            <Button
              variant="secondary"
              size="sm"
              loading={scanning}
              disabled={readOnly || connection !== 'connected'}
              onClick={() => void workspace.rescan()}
            >
              <RefreshCw aria-hidden="true" strokeWidth={1.75} />
              {COPY.rescan}
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={readOnly || !supported}
            onClick={() => shell().openDialog({ kind: 'openFolder' })}
          >
            <FolderOpen aria-hidden="true" strokeWidth={1.75} />
            {isFolder ? COPY.openOther : COPY.openFolder}
          </Button>
          {(isFolder || source.id === 'scale') && (
            <Button
              variant="ghost"
              size="sm"
              loading={busy === 'sample'}
              disabled={readOnly}
              onClick={() => void run('sample', () => workspace.openSample('sample'))}
            >
              {COPY.useSample}
            </Button>
          )}
        </div>
        {!supported && (
          <Banner tone="warning" icon={FolderOpen} className="mt-3">
            {COPY.unsupported}
          </Banner>
        )}
        {readOnly && (
          <Banner tone="info" icon={Eye} className="mt-3">
            {COPY.readOnly}
          </Banner>
        )}
      </SettingRow>
    </div>
  )
}
