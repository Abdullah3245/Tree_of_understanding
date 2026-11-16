import * as React from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MotionGlobalConfig } from 'motion/react'
import { beforeAll, describe, expect, it } from 'vitest'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useReturnFocus } from '@/app/useReturnFocus'

beforeAll(() => {
  MotionGlobalConfig.skipAnimations = true
})

// A dialog opened from state, as the shell does it: no Radix DialogTrigger, so Radix alone would drop focus on <body>.
function Harness({
  removeOpener = false,
  redirect,
}: {
  removeOpener?: boolean
  redirect?: () => HTMLElement | null
}) {
  const [open, setOpen] = React.useState(false)
  const returnFocus = useReturnFocus(open, redirect)
  return (
    <main id="main" tabIndex={-1}>
      {!(removeOpener && open) && (
        <button type="button" onClick={() => setOpen(true)}>
          Open guide
        </button>
      )}
      <button type="button">Elsewhere</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent onCloseAutoFocus={returnFocus}>
          <DialogTitle>Guide</DialogTitle>
          <DialogDescription>Steps</DialogDescription>
        </DialogContent>
      </Dialog>
    </main>
  )
}

describe('useReturnFocus', () => {
  it('gives focus back to the element that opened the dialog when Esc closes it', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const opener = screen.getByRole('button', { name: 'Open guide' })
    await user.click(opener)
    await screen.findByRole('dialog', { name: 'Guide' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(opener).toHaveFocus()
  })

  it('falls back to main#main when the opener is gone', async () => {
    const user = userEvent.setup()
    render(<Harness removeOpener />)
    await user.click(screen.getByRole('button', { name: 'Open guide' }))
    await screen.findByRole('dialog', { name: 'Guide' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('main')).toHaveFocus()
    expect(document.body).not.toHaveFocus()
  })

  it('lets a redirect win (a new map’s heading after "Create map")', async () => {
    const user = userEvent.setup()
    render(<Harness redirect={() => screen.getByRole('button', { name: 'Elsewhere' })} />)
    await user.click(screen.getByRole('button', { name: 'Open guide' }))
    await screen.findByRole('dialog', { name: 'Guide' })
    await user.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByRole('button', { name: 'Elsewhere' })).toHaveFocus()
  })
})
