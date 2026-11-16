// src/features/privacy/DemoModeSwitch.tsx — THE Demo-mode switch (sidebar card, Settings, anywhere else).
// On → setDemo(true) in one store update. Off → leaveDemo(): with a passcode set it asks for it first, so a visitor
// cannot flip private files back on (plan 50 §1).
import { forwardRef, useState } from 'react'
import { Switch } from '@/components/ui/switch'
import { leaveDemo, leaveDemoNeedsPasscode, setDemo } from '@/lib/privacy/actions'
import { useAppStore } from '@/lib/store'
import { PasscodeDialog } from '@/features/privacy/PasscodeDialog'

export interface DemoModeSwitchProps {
  id?: string
  'aria-label'?: string
  'aria-describedby'?: string
  className?: string
}

export const DemoModeSwitch = forwardRef<HTMLButtonElement, DemoModeSwitchProps>(
  function DemoModeSwitch(props, ref) {
    const on = useAppStore((s) => s.prefs.demoMode)
    const [asking, setAsking] = useState(false)
    const change = (next: boolean) => {
      if (next) setDemo(true)
      else if (leaveDemoNeedsPasscode()) setAsking(true)
      else void leaveDemo()
    }
    return (
      <>
        <Switch ref={ref} checked={on} onCheckedChange={change} {...props} />
        <PasscodeDialog mode="leaveDemo" open={asking} onOpenChange={setAsking} />
      </>
    )
  },
)
