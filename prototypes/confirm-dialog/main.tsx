// Prototype for heimdall #668, not part of the library. Do not merge.
import React, { useState } from 'react'
import ReactDOM from 'react-dom/client'
import { Modal, Button, TextInput, Icon } from '../../src/index'
import '../../src/index.css'
import '../../src/components/ConfirmDialog.css'
import './proto.css'

interface Props {
  isOpen: boolean
  onClose: () => void
  onConfirm: () => void
  title?: string
  subtitle?: string
  message: React.ReactNode
  confirmLabel?: string
  variant?: 'primary' | 'danger'
  loading?: boolean
  confirmDisabled?: boolean
  confirmText?: string
  initialTyped?: string
}

function ProtoConfirmDialog({ isOpen, onClose, onConfirm, title, subtitle, message, confirmLabel = 'Confirm', variant = 'danger', loading = false, confirmDisabled = false, confirmText, initialTyped = '' }: Props) {
  const [typed, setTyped] = useState(initialTyped)
  const matched = confirmText === undefined || typed === confirmText
  const blocked = loading || confirmDisabled || !matched
  const inputId = React.useId()
  return (
    <Modal isOpen={isOpen} onClose={loading ? () => {} : onClose} title={title} subtitle={subtitle}
      className={loading ? 'proto-locked' : undefined} aria-busy={loading || undefined}>
      <div className="confirm-dialog__message">{message}</div>
      {confirmText !== undefined && (
        <div className="proto-typed">
          <label htmlFor={inputId} className="proto-typed__label">
            Type <code>{confirmText}</code> to confirm
          </label>
          <TextInput id={inputId} mono value={typed} disabled={loading} autoFocus
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !blocked) onConfirm() }} />
        </div>
      )}
      <div className="confirm-dialog__footer">
        <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>Cancel</Button>
        <Button variant={variant} size="sm" onClick={onConfirm} disabled={blocked} aria-busy={loading || undefined}>
          {loading && <span className="proto-spin"><Icon name="spinner" size={14} /></span>}
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  )
}

const s = new URLSearchParams(location.search).get('s') ?? 'default'
const msg = <>Delete <code>cls_organism</code>? 47 individuals will be unlinked.</>
function App() {
  if (s === 'default') return <ProtoConfirmDialog isOpen onClose={() => {}} onConfirm={() => {}} title="Delete class" message={msg} confirmLabel="Delete" />
  if (s === 'typed-empty') return <ProtoConfirmDialog isOpen onClose={() => {}} onConfirm={() => {}} title="Delete class" message={msg} confirmLabel="Delete" confirmText="cls_organism" />
  if (s === 'typed-ok') return <ProtoConfirmDialog isOpen onClose={() => {}} onConfirm={() => {}} title="Delete class" message={msg} confirmLabel="Delete" confirmText="cls_organism" initialTyped="cls_organism" />
  return <ProtoConfirmDialog isOpen loading onClose={() => {}} onConfirm={() => {}} title="Delete class" message={msg} confirmLabel="Delete" confirmText="cls_organism" initialTyped="cls_organism" />
}
ReactDOM.createRoot(document.getElementById('root')!).render(<App />)
