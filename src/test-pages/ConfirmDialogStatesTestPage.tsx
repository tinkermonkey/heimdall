// Test page for tests/confirm-dialog-states.spec.ts (?example=confirm-dialog-states): a ConfirmDialog open on load
// with `confirmText` (#668). Confirm starts the "work" and never ends it, so the loading state stays put for the
// screenshot and for the checks that Escape, the backdrop and the close button do nothing meanwhile.
import { useState } from 'react'
import { ConfirmDialog } from '../components/ConfirmDialog'

export default function ConfirmDialogStatesTestPage() {
  const [open, setOpen] = useState(true)
  const [loading, setLoading] = useState(false)
  const [log, setLog] = useState<string[]>([])
  const note = (entry: string) => setLog((previous) => [...previous, entry])

  return (
    <div style={{ padding: '22px 28px', backgroundColor: 'rgb(var(--canvas-bg))', minHeight: '100vh' }}>
      <div data-testid="log" style={{ color: 'rgb(var(--canvas-fg-3))', fontFamily: 'var(--font-mono)', fontSize: 11 }}>
        {log.join(' ') || 'idle'}
      </div>
      <ConfirmDialog
        open={open}
        loading={loading}
        onClose={() => {
          note('close')
          setOpen(false)
        }}
        onConfirm={() => {
          note('confirm')
          setLoading(true)
        }}
        title="Delete class"
        message={
          <>
            Delete <code style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>cls_organism</code>? 47 individuals will be unlinked.
          </>
        }
        confirmLabel="Delete"
        confirmText="cls_organism"
      />
    </div>
  )
}
