// src/app/dialogs/ResetDialog.tsx — plan 60 §6.7 "Start fresh?". Undoable: the toast carries Undo.
import { RotateCcw } from 'lucide-react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { ShellDialogProps } from '@/app/dialogs/HelpDialog'
import { useReturnFocus } from '@/app/useReturnFocus'
import { workspace } from '@/lib/persist'
import { useAppStore } from '@/lib/store'

export function ResetDialog({ open, onOpenChange }: ShellDialogProps) {
  const navigate = useNavigate()
  const readOnly = useAppStore((s) => s.readOnly)
  const returnFocus = useReturnFocus(open)
  const reset = () => {
    workspace.resetWorkspace()
    onOpenChange(false)
    navigate('/')
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="sm" role="alertdialog" onCloseAutoFocus={returnFocus}>
        <DialogHeader>
          <DialogTitle>Start fresh?</DialogTitle>
          <DialogDescription>
            Reset the maps and connections to the starter workspace. Files on disk are not touched.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={reset} disabled={readOnly}>
            <RotateCcw aria-hidden="true" strokeWidth={1.75} />
            Reset workspace
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
