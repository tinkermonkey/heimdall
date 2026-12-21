import { useCallback, useRef, useState } from 'react'

export interface UseControllableOpenOptions {
  /** Controlled open state. When defined, the caller owns it: the component changes only when this does. */
  open?: boolean
  /** Starting state when `open` is not given. */
  defaultOpen?: boolean
  /** Called with the next state each time something asks to open or close, and only when that differs
   *  from the current one. */
  onOpenChange?: (open: boolean) => void
}

/**
 * The open state of a dropdown that can be controlled (`open` + `onOpenChange`) or left to the
 * component (`defaultOpen`). Returns the current state and a stable `setOpen(next)`: the one call for
 * the trigger, Escape, an outside click and an item pick alike, so each reports through `onOpenChange`
 * the same way. Controlled, `setOpen` only reports; the state follows `open`.
 */
export function useControllableOpen({
  open,
  defaultOpen = false,
  onOpenChange,
}: UseControllableOpenOptions): readonly [boolean, (next: boolean) => void] {
  const isControlled = open !== undefined
  const [internal, setInternal] = useState(defaultOpen)
  const current = isControlled ? open : internal

  // The latest state and callback, read by a stable setOpen.
  const currentRef = useRef(current)
  currentRef.current = current
  const onOpenChangeRef = useRef(onOpenChange)
  onOpenChangeRef.current = onOpenChange

  const setOpen = useCallback(
    (next: boolean) => {
      if (next === currentRef.current) return
      if (!isControlled) {
        // Before the re-render, so a second request in the same event (a pick that closes, then
        // Escape) doesn't report the same change twice.
        currentRef.current = next
        setInternal(next)
      }
      onOpenChangeRef.current?.(next)
    },
    [isControlled]
  )

  return [current, setOpen] as const
}
