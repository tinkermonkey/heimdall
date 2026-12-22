import { useCallback, useEffect, useRef, useState } from 'react'
import { useOverlayEscape } from './useOverlayEscape'

export interface UseDropdownMenuOptions {
  triggerRef: React.RefObject<HTMLElement>
  panelRef: React.RefObject<HTMLElement>
  isOpen: boolean
  /**
   * Whether the panel is drawn, when that differs from `isOpen` (EntityPicker keeps `isOpen` true with no
   * results to show). Only a drawn panel is on the overlay stack, so Escape never goes to a panel nobody sees.
   * Defaults to `isOpen`.
   */
  panelVisible?: boolean
  onClose: () => void
  itemSelector?: string
  restoreFocus?: boolean
}

export interface UseDropdownMenuReturn {
  focusedValue: string | null
  setFocusedValue: (value: string | null) => void
}

const DEFAULT_ITEM_SELECTOR = '[data-dropdown-item]:not([data-disabled])'
const SEARCH_SELECTOR = '[data-dropdown-search]'

export function useDropdownMenu({
  triggerRef,
  panelRef,
  isOpen,
  panelVisible = isOpen,
  onClose,
  itemSelector = DEFAULT_ITEM_SELECTOR,
  restoreFocus = true,
}: UseDropdownMenuOptions): UseDropdownMenuReturn {
  const [focusedValue, setFocusedValue] = useState<string | null>(null)
  const wasOpenRef = useRef(false)

  const getItems = useCallback((): string[] => {
    const panel = panelRef.current
    if (!panel) return []
    return Array.from(panel.querySelectorAll<HTMLElement>(itemSelector))
      .map((el) => el.getAttribute('data-dropdown-item'))
      .filter((v): v is string => v !== null)
  }, [panelRef, itemSelector])

  // Initialize focus on open; restore trigger focus on close.
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      wasOpenRef.current = true
      // A panel with a search input (data-dropdown-search) focuses that, not
      // its first item.
      if (!panelRef.current?.querySelector(SEARCH_SELECTOR)) {
        const items = getItems()
        setFocusedValue((prev) => (prev !== null && items.includes(prev) ? prev : items[0] ?? null))
      }
    } else if (!isOpen && wasOpenRef.current) {
      wasOpenRef.current = false
      setFocusedValue(null)
      if (restoreFocus) triggerRef.current?.focus()
    }
  }, [isOpen, getItems, restoreFocus, triggerRef, panelRef])

  // An open panel is the topmost overlay: Escape closes it and only it, even inside a Modal or a Lightbox.
  useOverlayEscape(isOpen && panelVisible, onClose)

  // Outside click.
  useEffect(() => {
    if (!isOpen) return

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node
      const trigger = triggerRef.current
      const panel = panelRef.current
      if (trigger?.contains(target) || panel?.contains(target)) return
      onClose()
    }

    document.addEventListener('mousedown', handleMouseDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
    }
  }, [isOpen, onClose, triggerRef, panelRef])

  // Arrow / Tab / Home / End nav — attached to both the trigger and the panel
  // so it works whether focus is on a combobox input (EntityPicker) or on a
  // focused item button (Select, FilterDropdown, RowMenu).
  useEffect(() => {
    if (!isOpen) return
    const trigger = triggerRef.current
    const panel = panelRef.current

    const handleKeyDown = (e: KeyboardEvent) => {
      const items = getItems()
      if (items.length === 0) return

      const target = e.target as HTMLElement | null
      const targetIsItem = target?.hasAttribute('data-dropdown-item')
      const targetIsSearch = target?.hasAttribute('data-dropdown-search')
      const search = panel?.querySelector<HTMLElement>(SEARCH_SELECTOR)
      // The row that has focus is the position: focusedValue is state, and trails focus for a render
      // after the panel opens, so a key pressed in that window must not read it as "nothing focused"
      // (#692). With no row focused (the trigger, the search input), fall back to the tracked item.
      const targetValue = targetIsItem ? target?.getAttribute('data-dropdown-item') ?? null : null
      const position = targetValue !== null && items.includes(targetValue) ? targetValue : focusedValue
      let currentIndex = position === null ? -1 : items.indexOf(position)
      // If the position doesn't match any item, use the first item
      if (currentIndex < 0) currentIndex = 0
      const lastIndex = items.length - 1
      // Nothing focused yet (focus is on the search input): the first or last item.
      const fromNothing = position === null

      // Back from the first item to the search input.
      const backToSearch = () => {
        if (!search || !targetIsItem || currentIndex !== 0) return false
        setFocusedValue(null)
        search.focus()
        return true
      }

      switch (e.key) {
        case 'ArrowDown': {
          e.preventDefault()
          const next = fromNothing ? 0 : currentIndex < lastIndex ? currentIndex + 1 : 0
          setFocusedValue(items[next])
          break
        }
        case 'ArrowUp': {
          e.preventDefault()
          if (backToSearch()) break
          const next = fromNothing ? lastIndex : currentIndex > 0 ? currentIndex - 1 : lastIndex
          setFocusedValue(items[next])
          break
        }
        case 'Tab': {
          if (targetIsSearch && !e.shiftKey) {
            e.preventDefault()
            setFocusedValue(items[0])
            break
          }
          if (!targetIsItem) return
          e.preventDefault()
          if (e.shiftKey && backToSearch()) break
          const delta = e.shiftKey ? -1 : 1
          const next = (currentIndex + delta + items.length) % items.length
          setFocusedValue(items[next])
          break
        }
        case 'Home': {
          // In the search input, Home and End move the caret.
          if (targetIsSearch) return
          e.preventDefault()
          setFocusedValue(items[0])
          break
        }
        case 'End': {
          if (targetIsSearch) return
          e.preventDefault()
          setFocusedValue(items[lastIndex])
          break
        }
      }
    }

    trigger?.addEventListener('keydown', handleKeyDown)
    panel?.addEventListener('keydown', handleKeyDown)
    return () => {
      trigger?.removeEventListener('keydown', handleKeyDown)
      panel?.removeEventListener('keydown', handleKeyDown)
    }
  }, [isOpen, focusedValue, getItems, triggerRef, panelRef])

  return { focusedValue, setFocusedValue }
}
