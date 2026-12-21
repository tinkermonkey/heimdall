import React, { useRef, useImperativeHandle } from 'react'
import { Icon } from './Icon'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useBodyOverflow } from '../hooks/useBodyOverflow'
import { useOverlayEscape } from '../hooks/useOverlayEscape'
import { useOverlayPortal } from '../hooks/useOverlayPortal'
import './Modal.css'

const noop = () => {}

export type ModalSize = 'sm' | 'md' | 'lg' | 'xl'

export interface ModalProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Whether the modal is shown. */
  open?: boolean
  /** @deprecated Use `open`. Kept as an alias until the next major; `open` wins when both are given. */
  isOpen?: boolean
  onClose: () => void
  title?: string
  subtitle?: string
  children: React.ReactNode
  footer?: React.ReactNode
  hintFooter?: string
  size?: ModalSize
  /**
   * Whether the user can close the modal (default `true`). When `false`, Escape and a click on the
   * backdrop do nothing and the close button stays in place, dimmed and disabled. A modal that cannot be
   * dismissed still takes the Escape key, so it never closes an overlay under it. For a dialog whose
   * action is running; `onClose` is still the app's to call.
   */
  dismissible?: boolean
  /**
   * A CSS selector, resolved inside the dialog, for the element that takes focus when the modal opens
   * (e.g. `'input[name="email"]'`). Left out, or when nothing matches or the match is disabled, the
   * first focusable element (the close button, or the first control in a modal without one) takes it.
   * Focus still returns to where it was when the modal closes.
   */
  initialFocus?: string
}

export const Modal = React.forwardRef<HTMLDivElement, ModalProps>(
  ({ open, isOpen: isOpenAlias, onClose, title, subtitle, children, footer, hintFooter, size = 'md', dismissible = true, initialFocus, className = '', ...props }, ref) => {
    const isOpen = open ?? isOpenAlias ?? false
    const titleId = React.useId()
    const backdropRef = useRef<HTMLDivElement>(null)
    const modalRef = useRef<HTMLDivElement>(null)

    useImperativeHandle(ref, () => modalRef.current as HTMLDivElement)

    const portal = useOverlayPortal({ mounted: isOpen, open: isOpen, baseZIndex: 200 })

    useFocusTrap(modalRef, isOpen && portal.ready, { initialFocus })
    useBodyOverflow(isOpen)

    // Registered even when not dismissible: the modal is still the topmost overlay, so Escape stops here.
    useOverlayEscape(isOpen, dismissible ? onClose : noop)

    const handleBackdropClick = (e: React.MouseEvent) => {
      if (dismissible && e.target === backdropRef.current) {
        onClose()
      }
    }

    if (!isOpen) return null

    return portal.renderOverlay(
      <div
        ref={backdropRef}
        className="modal-backdrop"
        style={portal.zIndex === undefined ? undefined : { zIndex: portal.zIndex }}
        onClick={handleBackdropClick}
        {...portal.overlayProps}
      >
        <div
          ref={modalRef}
          className={['modal', `modal--${size}`, className].filter(Boolean).join(' ')}
          role="dialog"
          aria-modal="true"
          aria-labelledby={title ? titleId : undefined}
          {...props}
        >
          {title && (
            <div className="modal__header">
              <div className="modal__header-text">
                <div id={titleId} className="modal__title">{title}</div>
                {subtitle && <div className="modal__subtitle">{subtitle}</div>}
              </div>
              <button
                type="button"
                className="modal__close"
                onClick={onClose}
                disabled={!dismissible}
                aria-label="Close dialog"
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          )}
          <div className="modal__body">{children}</div>
          {footer && <div className="modal__footer">{footer}</div>}
          {hintFooter && <div className="modal__foot-hint">{hintFooter}</div>}
        </div>
      </div>
    )
  }
)

Modal.displayName = 'Modal'

export default Modal
