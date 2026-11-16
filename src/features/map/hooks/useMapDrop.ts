// src/features/map/hooks/useMapDrop.ts — the map side of R7: file rows from the side panel and files from Finder /
// Explorer dropped onto a concept. The hovered concept is highlighted (data-drop-target) and a drop opens the
// relationship popover at the drop point. A drop on empty canvas does nothing (D8: dropEffect 'none').
import { useEffect, useMemo, useRef } from 'react'
import type { DragEvent as ReactDragEvent } from 'react'
import { isBubbleKey, unitIdOfKey } from '@/lib/graph/clusters'
import { TOAST } from '@/lib/copy'
import { acceptDrag, collectDrop, resolveDrop, type PendingFile } from '@/lib/fs/drop'
import type { Id } from '@/lib/model/types'
import { useAppStore } from '@/lib/store'
import { selectView } from '@/lib/store/view'
import { boxAt, setSvgFlag, type MapEngine } from '@/features/map/engine'
import { MAP_TEXT } from '@/features/map/strings'

export const SPRING_LOAD_MS = 600

export interface DropHandlers {
  onDragEnter(e: ReactDragEvent<HTMLDivElement>): void
  onDragOver(e: ReactDragEvent<HTMLDivElement>): void
  onDragLeave(e: ReactDragEvent<HTMLDivElement>): void
  onDrop(e: ReactDragEvent<HTMLDivElement>): void
}

/** Workspace provider, loaded on first use so the map does not pull the persistence layer into every test. */
async function provider() {
  const { workspace } = await import('@/lib/persist')
  return workspace.provider()
}

export function useMapDrop(engine: MapEngine): DropHandlers {
  const spring = useRef<{ key: string; timer: ReturnType<typeof setTimeout> } | null>(null)

  useEffect(() => {
    const clear = () => {
      if (spring.current) clearTimeout(spring.current.timer)
      spring.current = null
      setSvgFlag(engine, 'fileDrag', null)
      if (useAppStore.getState().dropTarget?.kind === 'concept') useAppStore.getState().setDropTarget(null)
    }
    window.addEventListener('dragend', clear)
    window.addEventListener('drop', clear)
    return () => {
      window.removeEventListener('dragend', clear)
      window.removeEventListener('drop', clear)
      if (spring.current) clearTimeout(spring.current.timer)
    }
  }, [engine])

  return useMemo(() => {
    const keyAt = (e: ReactDragEvent<HTMLDivElement>): string | null => {
      const fromDom = (e.target as Element | null)?.closest?.('[data-map-key]')?.getAttribute('data-map-key')
      if (fromDom) return fromDom
      engine.vp.refreshStage()
      return boxAt(engine.scene.current, engine.vp.toMap(e.clientX, e.clientY))
    }
    const stopSpring = () => {
      if (spring.current) clearTimeout(spring.current.timer)
      spring.current = null
    }
    const markCanvas = (on: boolean) => {
      setSvgFlag(engine, 'fileDrag', on ? 'true' : null)
    }

    const over = (e: ReactDragEvent<HTMLDivElement>) => {
      if (!acceptDrag(e.nativeEvent)) return
      markCanvas(true)
      const key = keyAt(e)
      const s = useAppStore.getState()
      if (key && !isBubbleKey(key)) {
        stopSpring()
        s.setDropTarget({ kind: 'concept', id: key })
        return
      }
      if (key && isBubbleKey(key)) {
        // Spring-loaded cluster: hovering a bubble for 600 ms opens it so its concepts become targets.
        if (spring.current?.key !== key) {
          stopSpring()
          const timer = setTimeout(() => {
            spring.current = null
            useAppStore.getState().setUnitCollapsed(unitIdOfKey(key), false)
          }, SPRING_LOAD_MS)
          spring.current = { key, timer }
        }
      } else stopSpring()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
      if (s.dropTarget?.kind === 'concept') s.setDropTarget(null)
    }

    return {
      onDragEnter: over,
      onDragOver: over,
      onDragLeave(e) {
        const next = e.relatedTarget as Node | null
        if (next && e.currentTarget.contains(next)) return
        stopSpring()
        markCanvas(false)
        if (useAppStore.getState().dropTarget?.kind === 'concept') useAppStore.getState().setDropTarget(null)
      },
      onDrop(e) {
        const collected = collectDrop(e.nativeEvent) // first statement: the DataTransfer empties after this handler
        e.preventDefault()
        stopSpring()
        markCanvas(false)
        const key = keyAt(e)
        const s = useAppStore.getState()
        s.setDropTarget(null)
        if (!key || isBubbleKey(key)) return
        const conceptId: Id = key
        const anchor = { x: e.clientX, y: e.clientY }
        const finish = (files: PendingFile[]) => {
          const state = useAppStore.getState()
          const view = selectView(state)
          const fresh = files.filter(
            (f) => f.status === 'outside' || !view.fileByPath.get(f.path)?.conceptIds.includes(conceptId),
          )
          if (files.length > 0 && fresh.length === 0) {
            state.pushToast({ kind: 'info', message: TOAST.alreadyLinked })
            return
          }
          if (fresh.length === 0) return
          state.proposeLink(fresh, conceptId, anchor)
        }
        if (collected.paths.length > 0) {
          finish(
            collected.paths.filter((p) => s.scan.byPath.has(p)).map((path) => ({ status: 'inside', path })),
          )
          return
        }
        void (async () => {
          try {
            const { files, skippedFolders } = await resolveDrop(
              collected,
              await provider(),
              useAppStore.getState().scan.byPath,
            )
            if (files.length === 0) {
              if (skippedFolders > 0 || collected.files.length > 0)
                useAppStore.getState().pushToast({ kind: 'info', message: MAP_TEXT.foldersCannotLink })
              return
            }
            finish(files)
          } catch {
            // No provider (workspace not ready): outside files can still be offered for import.
            finish(collected.files.map((file) => ({ status: 'outside', file })))
          }
        })()
      },
    }
  }, [engine])
}
