import { useState } from 'react'
import { Button } from '../components/Button'
import { ToastProvider, useToast } from '../components/ToastProvider'

// ToastProvider and useToast (#671): a page behind the stack, and buttons that show toasts the way
// an app would. The Playwright spec screenshots the stack in both canvases and at phone width.

const mono = 'var(--font-mono)'
const eyebrow = { fontFamily: mono, fontSize: 10, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'rgb(var(--canvas-fg-3))' } as const

function Controls() {
  const { toast, dismiss } = useToast()
  const [undone, setUndone] = useState(0)
  const [lastId, setLastId] = useState('')

  // duration 0 keeps the stack still for a screenshot.
  const showStack = () => {
    toast({ variant: 'success', title: 'Class saved', subtitle: 'cls_organism', duration: 0 })
    toast({ variant: 'info', title: 'Class deleted', subtitle: 'cls_tissue', duration: 0, action: { label: 'Undo', onClick: () => setUndone((n) => n + 1) } })
    toast({ variant: 'error', title: 'Apply failed', subtitle: '3 operations are stale. Refresh the run.', duration: 0 })
  }
  // No duration anywhere: each toast takes its default.
  const showDefaults = () => {
    toast({ variant: 'success', title: 'Default 4 s' })
    toast({ variant: 'error', title: 'Error stays' })
    toast({ variant: 'info', title: 'Action 8 s', action: { label: 'Undo', onClick: () => undefined } })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={eyebrow}>Toast provider</div>
      <p style={{ margin: 0, fontSize: 14, color: 'rgb(var(--canvas-fg-2))', maxWidth: 420 }}>
        Toasts stack in the provider's viewport, newest at the bottom. Errors stay until dismissed; a toast with an action lasts 8 s and pauses on hover or focus.
      </p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Button variant="secondary" size="sm" onClick={showStack} data-testid="show-stack">Show stack</Button>
        <Button variant="secondary" size="sm" onClick={showDefaults} data-testid="show-defaults">Show defaults</Button>
        <Button variant="secondary" size="sm" onClick={() => setLastId(toast({ title: 'By id', duration: 0 }))} data-testid="show-one">Show one</Button>
        <Button variant="secondary" size="sm" onClick={() => dismiss(lastId)} data-testid="dismiss-one">Dismiss it</Button>
      </div>
      <div data-testid="undone" style={{ fontFamily: mono, fontSize: 12, color: 'rgb(var(--canvas-fg-2))' }}>undone: {undone}</div>
    </div>
  )
}

export default function ToastProviderTestPage() {
  return (
    <ToastProvider>
      <div style={{ padding: '22px 26px 32px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh', boxSizing: 'border-box' }}>
        <Controls />
      </div>
    </ToastProvider>
  )
}
