import React, { useRef, useImperativeHandle } from 'react'
import './Drawer.css'
import { Icon } from './Icon'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useBodyOverflow } from '../hooks/useBodyOverflow'
import { useOverlayEscape } from '../hooks/useOverlayEscape'
import { useOverlayPortal } from '../hooks/useOverlayPortal'

export interface DrawerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  /** Whether the drawer is shown. */
  open?: boolean
  /** @deprecated Use `open`. Kept as an alias until the next major; `open` wins when both are given. */
  isOpen?: boolean
  onClose: () => void
  /** The drawer's heading and its accessible name. A string, or a node of inline content (a name, an
   *  editable title, a status chip): it renders inside the `<h2>` that `aria-labelledby` points at. */
  title?: React.ReactNode
  /** Actions in the header, before the close button. */
  headerAction?: React.ReactNode
  /** Pinned below the scrolling body (a button row, an autosave status). */
  footer?: React.ReactNode
  /** Leave out the close button, for a drawer whose actions carry their own. Escape and a backdrop click still close it. Default: false. */
  hideClose?: boolean
  position?: 'left' | 'right'
  width?: string
  children: React.ReactNode
  keepMounted?: boolean
}

export const Drawer = React.forwardRef<HTMLDivElement, DrawerProps>(
  ({ open, isOpen: isOpenAlias, onClose, title, headerAction, footer, hideClose = false, position = 'right', width = '320px', children, className = '', keepMounted = false, ...props }, ref) => {
    const isOpen = open ?? isOpenAlias ?? false
    const titleId = React.useId()
    const drawerRef = useRef<HTMLDivElement>(null)

    useImperativeHandle(ref, () => drawerRef.current as HTMLDivElement)

    const portal = useOverlayPortal({ mounted: keepMounted || isOpen, open: isOpen, baseZIndex: 200 })

    useFocusTrap(drawerRef, isOpen && portal.ready)
    useBodyOverflow(isOpen)

    useOverlayEscape(isOpen, onClose)

    const hasTitle = title != null && title !== false && title !== ''
    const showHeader = hasTitle || Boolean(headerAction) || !hideClose

    const handleBackdropClick = (e: React.MouseEvent) => {
      if (e.target === e.currentTarget) {
        onClose()
      }
    }

    if (!keepMounted && !isOpen) {
      return null
    }

    return portal.renderOverlay(
      <div
        className="drawer-backdrop"
        onClick={isOpen ? handleBackdropClick : undefined}
        style={{ display: isOpen ? 'block' : 'none', zIndex: portal.zIndex }}
        {...portal.overlayProps}
      >
        <div
          ref={drawerRef}
          className={['drawer', `drawer--${position}`, className].filter(Boolean).join(' ')}
          style={{ width }}
          role="dialog"
          aria-modal={isOpen}
          aria-labelledby={hasTitle ? titleId : undefined}
          data-open={isOpen ? 'true' : 'false'}
          {...props}
        >
          {showHeader && (
            <div className={['drawer__header', !hasTitle ? 'drawer__header--no-title' : ''].filter(Boolean).join(' ')}>
              {hasTitle && <h2 id={titleId} className="drawer__title">{title}</h2>}
              {headerAction && <div className="drawer__header-action">{headerAction}</div>}
              {!hideClose && (
                <button
                  type="button"
                  className="drawer__close"
                  onClick={onClose}
                  aria-label="Close drawer"
                >
                  <Icon name="x" size={14} />
                </button>
              )}
            </div>
          )}
          <div className="drawer__body">{children}</div>
          {footer && <div className="drawer__footer">{footer}</div>}
        </div>
      </div>
    )
  }
)

Drawer.displayName = 'Drawer'

export default Drawer
