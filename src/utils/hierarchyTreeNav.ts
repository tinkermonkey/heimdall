/**
 * Keyboard navigation for HierarchyTree, the WAI-ARIA tree pattern as a pure function: given a key,
 * the visible rows (top to bottom, each with its level and, when it can open, whether it is open) and
 * the row that has focus, say what to do. HierarchyTree reads the rows from the DOM and applies it.
 */
export interface TreeNavItem {
  /** aria-level: 1 for a root row. */
  level: number
  /** `true` open, `false` closed, `undefined` for a row that cannot open. */
  expanded?: boolean
}

export type TreeKeyAction = { type: 'focus'; index: number } | { type: 'expand' } | { type: 'collapse' }

export function hierarchyKeyAction(key: string, items: readonly TreeNavItem[], current: number): TreeKeyAction | null {
  const item = items[current]
  if (!item) return null
  const focus = (index: number): TreeKeyAction | null => (index >= 0 && index < items.length && index !== current ? { type: 'focus', index } : null)
  switch (key) {
    case 'ArrowDown':
      return focus(current + 1)
    case 'ArrowUp':
      return focus(current - 1)
    case 'Home':
      return focus(0)
    case 'End':
      return focus(items.length - 1)
    case 'ArrowRight':
      if (item.expanded === false) return { type: 'expand' }
      // An open row steps into its first child, the next row when that is one level deeper.
      if (item.expanded === true && items[current + 1] && items[current + 1].level > item.level) return focus(current + 1)
      return null
    case 'ArrowLeft': {
      if (item.expanded === true) return { type: 'collapse' }
      // Anything else goes to its parent: the nearest row above with a lower level.
      for (let i = current - 1; i >= 0; i--) if (items[i].level < item.level) return focus(i)
      return null
    }
    default:
      return null
  }
}
