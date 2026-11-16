// src/app/ErrorBoundary.tsx — keeps one failing part from blanking the whole app. ScreenBoundary wraps the routed
// screen: the sidebar, topbar and status bar stay usable and the screen offers a retry. SlotBoundary wraps the small
// always-mounted pieces (palette, popovers, progress) and simply renders nothing if one of them throws.
import * as React from 'react'
import { TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'

interface BoundaryProps {
  children: React.ReactNode
  /** Changing this value clears the error (the screen boundary uses the route). */
  resetKey?: string
  /** What to show instead; receives a retry callback. */
  fallback(retry: () => void): React.ReactNode
  /** Names the part in the console message. */
  name: string
}
interface BoundaryState {
  error: Error | null
  resetKey?: string
}

class Boundary extends React.Component<BoundaryProps, BoundaryState> {
  override state: BoundaryState = { error: null, resetKey: this.props.resetKey }

  static getDerivedStateFromError(error: Error): Partial<BoundaryState> {
    return { error }
  }

  static getDerivedStateFromProps(props: BoundaryProps, state: BoundaryState): Partial<BoundaryState> | null {
    return props.resetKey !== state.resetKey ? { error: null, resetKey: props.resetKey } : null
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo) {
    // Messages and stacks only: components never put file contents in an Error.
    console.error(`[${this.props.name}]`, error, info.componentStack)
  }

  retry = () => this.setState({ error: null })

  override render() {
    return this.state.error ? this.props.fallback(this.retry) : this.props.children
  }
}

export function ScreenBoundary({ children, resetKey }: { children: React.ReactNode; resetKey: string }) {
  return (
    <Boundary
      name="screen"
      resetKey={resetKey}
      fallback={(retry) => (
        <div className="grid flex-1 place-items-center p-10" data-slot="screen-error">
          <EmptyState
            size="page"
            icon={TriangleAlert}
            title="This screen ran into a problem."
            body="Your maps, links and files are safe. Try again, or go back to Home."
            action={<Button onClick={retry}>Try again</Button>}
            secondary={
              <Button variant="secondary" asChild>
                <a href="#/">Go home</a>
              </Button>
            }
          />
        </div>
      )}
    >
      {children}
    </Boundary>
  )
}

export function SlotBoundary({ children, name }: { children: React.ReactNode; name: string }) {
  return (
    <Boundary name={name} fallback={() => null}>
      {children}
    </Boundary>
  )
}
