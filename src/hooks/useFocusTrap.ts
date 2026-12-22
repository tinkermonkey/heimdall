import { useEffect, useRef } from 'react'

const FOCUSABLE_SELECTORS = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
]

export interface UseFocusTrapOptions {
  mode?: 'modal' | 'popup'
  /**
   * Focus the first focusable element when the trap activates. Default: true in 'modal' mode,
   * false in 'popup' mode. Doing this here, in the same effect whose cleanup restores focus,
   * keeps the hand-off correct when React StrictMode re-runs the effect on mount.
   *
   * A string is a CSS selector, resolved inside the trapped element, for the element to focus instead of
   * the first one (e.g. `'.my-dialog input'`). When nothing matches it, the selector is not valid CSS, or the match is disabled or not
   * focusable, the first focusable element takes the focus as it would without a selector. Focus still
   * returns to the previously focused element when the trap releases.
   */
  initialFocus?: boolean | string
}

export function useFocusTrap(
  ref: React.RefObject<HTMLElement>,
  isActive: boolean,
  options?: UseFocusTrapOptions
) {
  const previousActiveElementRef = useRef<HTMLElement | null>(null)
  const mode = options?.mode ?? 'modal'
  const initialFocus = options?.initialFocus ?? mode === 'modal'

  useEffect(() => {
    if (!isActive || !ref.current) return

    previousActiveElementRef.current = document.activeElement as HTMLElement

    const getFocusableElements = () => {
      if (!ref.current) return [] as HTMLElement[]
      return Array.from(
        ref.current.querySelectorAll(FOCUSABLE_SELECTORS.join(','))
      ) as HTMLElement[]
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return

      const focusableElements = getFocusableElements()
      if (focusableElements.length === 0) return

      const firstElement = focusableElements[0]
      const lastElement = focusableElements[focusableElements.length - 1]

      if (e.shiftKey) {
        // The trapped element itself can hold focus (a dialog focused so its keys work): it sits before the first control.
        if (document.activeElement === firstElement || document.activeElement === ref.current) {
          e.preventDefault()
          lastElement.focus()
        }
      } else {
        if (document.activeElement === lastElement) {
          e.preventDefault()
          firstElement.focus()
        }
      }
    }

    const initialFocusableElements = getFocusableElements()
    if (initialFocusableElements.length > 0 && initialFocus) {
      let preferred: HTMLElement | undefined
      if (typeof initialFocus === 'string') {
        try {
          preferred = initialFocusableElements.find((el) => el.matches(initialFocus))
        } catch {
          // Not a valid selector: the first focusable element takes the focus, as with no match.
        }
      }
      ;(preferred ?? initialFocusableElements[0]).focus()
    }

    ref.current.addEventListener('keydown', handleKeyDown)

    return () => {
      ref.current?.removeEventListener('keydown', handleKeyDown)
      const previousElement = previousActiveElementRef.current
      if (previousElement && document.body.contains(previousElement)) {
        previousElement.focus()
      }
    }
  }, [ref, isActive, mode, initialFocus])
}
