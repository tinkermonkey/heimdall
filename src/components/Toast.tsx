import React, { useCallback, useEffect, useRef, useState } from 'react'
import './Toast.css'
import { Icon, IconName } from './Icon'

export type ToastVariant = 'success' | 'error' | 'warning' | 'info'

export interface ToastProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Whether the toast is shown. */
  open?: boolean
  /** @deprecated Use `open`. Kept as an alias until the next major; `open` wins when both are given. */
  isOpen?: boolean
  onClose: () => void
  title?: string
  subtitle?: string
  variant?: ToastVariant
  icon?: IconName
  /** Milliseconds before `onClose` is called; 0 keeps the toast until it is dismissed. Default 4000. */
  duration?: number
  /** One text button under the message. `onClick` does not dismiss the toast: the caller closes it. */
  action?: ToastAction
  /**
   * Pauses the auto-dismiss timer while the pointer is over the toast or focus is inside it, and
   * resumes with the time that was left. On by default.
   */
  pauseOnInteraction?: boolean
}

export interface ToastAction {
  label: string
  onClick: () => void
}

const variantIcons: Record<ToastVariant, IconName> = {
  success: 'check',
  error: 'x',
  warning: 'alert',
  info: 'info',
}

const variantColors: Record<ToastVariant, string> = {
  success: 'emerald',
  error: 'rose',
  warning: 'amber',
  info: 'cyan',
}

export const Toast = React.forwardRef<HTMLDivElement, ToastProps>(
  ({
    open,
    isOpen: isOpenAlias,
    onClose,
    title,
    subtitle,
    variant = 'info',
    icon,
    duration = 4000,
    action,
    pauseOnInteraction = true,
    className = '',
    onMouseEnter,
    onMouseLeave,
    onFocus,
    onBlur,
    ...props
  }, ref) => {
    const isOpen = open ?? isOpenAlias ?? false
    const [hovered, setHovered] = useState(false)
    const [focused, setFocused] = useState(false)
    const paused = pauseOnInteraction && (hovered || focused)

    // The latest onClose, so a caller's inline handler does not restart the timer on every render.
    const onCloseRef = useRef(onClose)
    onCloseRef.current = onClose

    // Time left on the timer; a pause keeps it, a new open or a new duration starts it over.
    const remaining = useRef(duration)
    useEffect(() => {
      remaining.current = duration
    }, [isOpen, duration])

    useEffect(() => {
      if (!isOpen || !duration || paused) return
      const startedAt = Date.now()
      const timer = setTimeout(() => onCloseRef.current(), remaining.current)
      return () => {
        clearTimeout(timer)
        remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt))
      }
    }, [isOpen, duration, paused])

    // A toast that closes while the pointer or focus was in it is not hovered or focused when it opens again.
    useEffect(() => {
      if (!isOpen) {
        setHovered(false)
        setFocused(false)
      }
    }, [isOpen])

    const handleMouseEnter = useCallback(
      (event: React.MouseEvent<HTMLDivElement>) => {
        setHovered(true)
        onMouseEnter?.(event)
      },
      [onMouseEnter]
    )
    const handleMouseLeave = useCallback(
      (event: React.MouseEvent<HTMLDivElement>) => {
        setHovered(false)
        onMouseLeave?.(event)
      },
      [onMouseLeave]
    )
    const handleFocus = useCallback(
      (event: React.FocusEvent<HTMLDivElement>) => {
        setFocused(true)
        onFocus?.(event)
      },
      [onFocus]
    )
    const handleBlur = useCallback(
      (event: React.FocusEvent<HTMLDivElement>) => {
        // Focus moving between the toast's own buttons is still focus inside it.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocused(false)
        onBlur?.(event)
      },
      [onBlur]
    )

    if (!isOpen) return null

    const iconName = icon || variantIcons[variant]
    const color = variantColors[variant]

    return (
      <div
        ref={ref}
        className={['toast', `toast--${variant}`, className].filter(Boolean).join(' ')}
        role={variant === 'error' || variant === 'warning' ? 'alert' : 'status'}
        aria-live={variant === 'error' || variant === 'warning' ? 'assertive' : 'polite'}
        aria-atomic="true"
        {...props}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        onFocus={handleFocus}
        onBlur={handleBlur}
      >
        <div className={`toast__icon toast__icon--${color}`}>
          <Icon name={iconName} size={12} />
        </div>
        <div className="toast__content">
          {title && <div className="toast__title">{title}</div>}
          {subtitle && <div className="toast__subtitle">{subtitle}</div>}
          {action && (
            <button type="button" className="toast__action" onClick={action.onClick}>
              {action.label}
            </button>
          )}
        </div>
        <button
          type="button"
          className="toast__close"
          onClick={onClose}
          aria-label="Dismiss notification"
        >
          <Icon name="x" size={14} />
        </button>
      </div>
    )
  }
)

Toast.displayName = 'Toast'

export default Toast
