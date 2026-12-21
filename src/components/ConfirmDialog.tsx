import React, { useEffect, useRef, useState } from 'react'
import { Modal } from './Modal'
import { Button } from './Button'
import { Field } from './Field'
import { TextInput } from './TextInput'
import './ConfirmDialog.css'

export type ConfirmDialogVariant = 'primary' | 'danger'

export interface ConfirmDialogProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title' | 'children'> {
  /** Whether the dialog is shown. */
  open?: boolean
  /** @deprecated Use `open`. Kept as an alias until the next major; `open` wins when both are given. */
  isOpen?: boolean
  onClose: () => void
  onConfirm: () => void
  title?: string
  subtitle?: string
  message: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  variant?: ConfirmDialogVariant
  /**
   * The action is running. Both buttons are off, Confirm shows a spinner, the dialog is `aria-busy`, and it
   * cannot be closed (Escape, a click on the backdrop and the close button do nothing) until the app clears
   * this. The app keeps owning the async work: it sets `loading` when `onConfirm` starts it, and closes the
   * dialog (or clears `loading`) when it ends.
   */
  loading?: boolean
  /** Keeps Confirm off, for a condition the app holds (a form that is not valid yet). Cancel still works. */
  confirmDisabled?: boolean
  /**
   * Gates Confirm on typing this text: a "Type `<text>` to confirm" label over a mono input. Confirm stays off
   * until the input equals the text exactly (case and spaces count), and Enter in the input confirms once it
   * does. The input is cleared when the dialog closes. An empty string gates nothing.
   */
  confirmText?: string
}

export const ConfirmDialog = React.forwardRef<HTMLDivElement, ConfirmDialogProps>(
  (
    {
      open,
      isOpen,
      onClose,
      onConfirm,
      title,
      subtitle,
      message,
      confirmLabel = 'Confirm',
      cancelLabel = 'Cancel',
      variant = 'danger',
      loading = false,
      confirmDisabled = false,
      confirmText,
      ...props
    },
    ref
  ) => {
    const shown = open ?? isOpen ?? false
    const [typed, setTyped] = useState('')

    // A dialog opened again starts with an empty input.
    useEffect(() => {
      if (!shown) setTyped('')
    }, [shown])

    // Pressing Enter in the input starts the action, and `loading` then disables the input the focus was in.
    // A browser drops focus to the page behind the dialog when that happens, so it is handed to Confirm
    // (which stays focusable while loading) and Tab keeps cycling inside the dialog.
    const inputRef = useRef<HTMLInputElement>(null)
    const confirmRef = useRef<HTMLButtonElement | HTMLAnchorElement>(null)
    useEffect(() => {
      if (!loading) return
      const active = document.activeElement
      if (!active || active === document.body || active === inputRef.current) confirmRef.current?.focus()
    }, [loading])

    const gated = !!confirmText
    const confirmBlocked = confirmDisabled || (gated && typed !== confirmText)

    return (
      <Modal
        ref={ref}
        open={shown}
        onClose={onClose}
        title={title}
        subtitle={subtitle}
        dismissible={!loading}
        initialFocus={gated ? '.confirm-dialog__typed input' : undefined}
        aria-busy={loading || undefined}
        {...props}
      >
        <div className="confirm-dialog__message">{message}</div>
        {gated && (
          <Field
            className="confirm-dialog__typed"
            label={
              <>
                Type <code className="confirm-dialog__typed-text">{confirmText}</code> to confirm
              </>
            }
          >
            <TextInput
              ref={inputRef}
              mono
              value={typed}
              disabled={loading}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => setTyped(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && !loading && !confirmBlocked) onConfirm()
              }}
            />
          </Field>
        )}
        <div className="confirm-dialog__footer">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          {/* While loading, Confirm is `loading` (aria-disabled, still focusable) rather than `disabled`, so focus stays on it. */}
          <Button ref={confirmRef} variant={variant} size="sm" onClick={onConfirm} loading={loading} disabled={!loading && confirmBlocked}>
            {confirmLabel}
          </Button>
        </div>
      </Modal>
    )
  }
)

ConfirmDialog.displayName = 'ConfirmDialog'

export default ConfirmDialog
