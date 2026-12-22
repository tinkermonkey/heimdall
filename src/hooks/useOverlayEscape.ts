import { useEffect, useRef } from 'react'

export interface OverlayEscapeStack {
  /** Adds an overlay to the top of the stack; returns a function that removes it again. */
  register: (onClose: () => void) => () => void
  /**
   * Closes the topmost registered overlay when `e` is Escape. Returns whether one was closed.
   * An Escape pressed during an IME composition (`isComposing`) belongs to the composition: it
   * cancels it and closes nothing.
   */
  handleKeyDown: (e: { key: string; isComposing?: boolean }) => boolean
  size: () => number
}

/**
 * Open overlays in the order they opened. Only the last one reacts to Escape, so an editor
 * drawer opened from inside another drawer closes alone and the outer one keeps its state.
 */
export function createOverlayEscapeStack(): OverlayEscapeStack {
  const stack: Array<{ onClose: () => void }> = []
  return {
    register(onClose) {
      const entry = { onClose }
      stack.push(entry)
      return () => {
        const i = stack.indexOf(entry)
        if (i !== -1) stack.splice(i, 1)
      }
    },
    handleKeyDown(e) {
      if (e.key !== 'Escape' || e.isComposing || stack.length === 0) return false
      stack[stack.length - 1].onClose()
      return true
    },
    size: () => stack.length,
  }
}

// One stack, one document listener, shared by every overlay on the page (Modal, ConfirmDialog, Drawer,
// Lightbox, Tooltip, Popover, CommandPalette, dropdown panels and the others that call useOverlayEscape).
const sharedStack = createOverlayEscapeStack()
let listening = false

const onDocumentKeyDown = (e: KeyboardEvent) => {
  sharedStack.handleKeyDown(e)
}

/**
 * Calls `onClose` on Escape while `isOpen`, but only when this is the topmost open overlay.
 * Overlays are ordered by when they opened. A changed `onClose` keeps its place in the order.
 */
export function useOverlayEscape(isOpen: boolean, onClose: () => void) {
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!isOpen) return
    const unregister = sharedStack.register(() => onCloseRef.current())
    if (!listening) {
      document.addEventListener('keydown', onDocumentKeyDown)
      listening = true
    }
    return () => {
      unregister()
      if (sharedStack.size() === 0 && listening) {
        document.removeEventListener('keydown', onDocumentKeyDown)
        listening = false
      }
    }
  }, [isOpen])
}
