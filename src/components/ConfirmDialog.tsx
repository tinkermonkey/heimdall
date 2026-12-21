import React from 'react'
import { Modal } from './Modal'
import { Button } from './Button'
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
      ...props
    },
    ref
  ) => {
    return (
      <Modal
        ref={ref}
        open={open ?? isOpen ?? false}
        onClose={onClose}
        title={title}
        subtitle={subtitle}
        {...props}
      >
        <div className="confirm-dialog__message">{message}</div>
        <div className="confirm-dialog__footer">
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={variant}
            size="sm"
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </div>
      </Modal>
    )
  }
)

ConfirmDialog.displayName = 'ConfirmDialog'

export default ConfirmDialog
