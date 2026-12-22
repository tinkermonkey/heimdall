import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import './ToastProvider.css'
import { Toast, type ToastAction, type ToastVariant } from './Toast'

/** What `toast()` takes. Everything is optional; a toast with no title or subtitle is empty. */
export interface ToastOptions {
  variant?: ToastVariant
  title?: string
  subtitle?: string
  /**
   * Milliseconds before the toast closes; 0 keeps it until it is dismissed. An explicit value always
   * wins. Left out it is 4000, 0 for `error`, and 8000 when there is an `action`. An `error` with an
   * `action` also stays until dismissed.
   */
  duration?: number
  /** One text button under the message (#637). It does not dismiss the toast: call `dismiss(id)`. */
  action?: ToastAction
}

export interface ToastApi {
  /** Shows a toast at the bottom of the stack and returns its id. */
  toast: (options: ToastOptions) => string
  /** Removes the toast with this id; an id that is gone already does nothing. */
  dismiss: (id: string) => void
}

export interface ToastProviderProps {
  children?: React.ReactNode
}

interface ToastEntry extends ToastOptions {
  id: string
}

const DEFAULT_DURATION = 4000
const ACTION_DURATION = 8000

/** The duration a toast gets when the caller gives none. */
function defaultDuration({ variant, action }: ToastOptions): number {
  if (variant === 'error') return 0
  return action ? ACTION_DURATION : DEFAULT_DURATION
}

const ToastContext = createContext<ToastApi | null>(null)

/**
 * Wrap the app once. It keeps the open toasts and draws them in a fixed bottom-right viewport,
 * newest at the bottom (full width on a phone). Each toast is a `Toast`, so its action slot and
 * its pause on hover or focus work as they do alone. Use `useToast()` to show and dismiss them.
 */
export function ToastProvider({ children }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastEntry[]>([])
  const nextId = useRef(0)

  const dismiss = useCallback((id: string) => {
    setToasts((current) => (current.some((t) => t.id === id) ? current.filter((t) => t.id !== id) : current))
  }, [])

  const toast = useCallback((options: ToastOptions) => {
    const id = `toast-${++nextId.current}`
    setToasts((current) => [...current, { ...options, id }])
    return id
  }, [])

  // The functions never change, so a component that calls useToast() does not render when toasts come and go.
  const api = useMemo<ToastApi>(() => ({ toast, dismiss }), [toast, dismiss])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toast-viewport" role="region" aria-label="Notifications">
        {toasts.map(({ id, duration, ...options }) => (
          <Toast
            key={id}
            open
            {...options}
            duration={duration ?? defaultDuration(options)}
            onClose={() => dismiss(id)}
            // Polite, and assertive for an error only (Toast alone also makes a warning assertive).
            role={options.variant === 'error' ? 'alert' : 'status'}
            aria-live={options.variant === 'error' ? 'assertive' : 'polite'}
          />
        ))}
      </div>
    </ToastContext.Provider>
  )
}

ToastProvider.displayName = 'ToastProvider'

/** `{ toast, dismiss }` from the enclosing `ToastProvider`. Throws outside one. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext)
  if (!api) throw new Error('useToast must be used inside a <ToastProvider>.')
  return api
}

export default ToastProvider
