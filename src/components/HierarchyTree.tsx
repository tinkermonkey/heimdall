import React from 'react'
import { HierarchyTreeContext } from './hierarchyTreeContext'
import { hierarchyKeyAction } from '../utils/hierarchyTreeNav'
import './HierarchyTree.css'

export interface HierarchyTreeProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode
}

const ITEM = '[role="treeitem"]'

/** The tree's own rows, in document order (a tree nested in a row is left to itself). */
function itemsOf(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(ITEM)).filter((el) => el.closest('[role="tree"]') === root)
}

/**
 * The container for `HierarchyRow`s, an ARIA tree. Its rows are treeitems and focus is a roving
 * tabindex (one tab stop). Up and Down move between rows, Right opens a closed row or steps into its
 * first child, Left closes an open row or goes to its parent, Home and End jump to the first and last
 * row; Enter and Space select (Space on a row with no `onSelect` still does not scroll the page). The
 * app keeps the rows, their expanded state and any lazy loading. When the row that has focus leaves
 * the tree (Enter on "+ N more" swaps it for the loaded rows, or its parent closes) and the tree
 * re-renders for it (keep that state in a parent of the tree), the tab stop and focus move to the
 * selected row, else the first; focus that was outside the tree is left alone.
 */
export const HierarchyTree = React.forwardRef<HTMLDivElement, HierarchyTreeProps>(
  ({ className = '', children, onKeyDown, ...props }, ref) => {
    const classNames = ['hierarchy-tree', className].filter(Boolean).join(' ')
    const rootRef = React.useRef<HTMLDivElement | null>(null)
    const [activeId, setActiveId] = React.useState<string | null>(null)

    const setRef = React.useCallback(
      (node: HTMLDivElement | null) => {
        rootRef.current = node
        if (typeof ref === 'function') ref(node)
        else if (ref) ref.current = node
      },
      [ref],
    )

    // Whether focus was inside the tree when this render began: by the time the effect runs, a focused
    // row that left has taken focus with it and `document.activeElement` is the body.
    const focusWasInside = React.useRef(false)
    focusWasInside.current = typeof document !== 'undefined' && !!rootRef.current?.contains(document.activeElement)
    const restoreFocus = React.useRef(false)

    // The tab stop is the row that last had focus; when there is none, or it left the tree (its parent
    // closed), the selected row, else the first. Focus that was in the tree follows the tab stop.
    React.useEffect(() => {
      const root = rootRef.current
      if (!root) return
      const items = itemsOf(root)
      if (items.length === 0 || items.some((el) => el.dataset.hierarchyId === activeId)) return
      const pick = items.find((el) => el.getAttribute('aria-selected') === 'true') ?? items[0]
      if (focusWasInside.current && !root.contains(document.activeElement)) restoreFocus.current = true
      setActiveId(pick.dataset.hierarchyId ?? null)
    })
    React.useEffect(() => {
      const root = rootRef.current
      if (!restoreFocus.current || !root || activeId === null) return
      const row = itemsOf(root).find((el) => el.dataset.hierarchyId === activeId)
      if (!row) return
      restoreFocus.current = false
      row.focus()
    })

    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(event)
      const root = rootRef.current
      const target = event.target as HTMLElement
      if (event.defaultPrevented || !root || event.altKey || event.ctrlKey || event.metaKey || target.getAttribute('role') !== 'treeitem') return
      const items = itemsOf(root)
      const action = hierarchyKeyAction(
        event.key,
        items.map((el) => {
          const expanded = el.getAttribute('aria-expanded')
          return { level: Number(el.getAttribute('aria-level')) || 1, expanded: expanded === null ? undefined : expanded === 'true' }
        }),
        items.indexOf(target),
      )
      // Enter and Space select through the row's own handler, which is there only with `onSelect`.
      if (!action) {
        if (event.key === ' ') event.preventDefault()
        return
      }
      event.preventDefault()
      if (action.type === 'focus') items[action.index].focus()
      // Opening and closing go through the chevron, the one path the mouse takes too, so a controlled
      // row asks its caller and an uncontrolled one flips itself.
      else target.querySelector<HTMLElement>('.hierarchy-row__chevron')?.click()
    }

    const context = React.useMemo(() => ({ activeId, setActiveId }), [activeId])

    return (
      <HierarchyTreeContext.Provider value={context}>
        <div ref={setRef} className={classNames} role="tree" onKeyDown={handleKeyDown} {...props}>
          {children}
        </div>
      </HierarchyTreeContext.Provider>
    )
  },
)

HierarchyTree.displayName = 'HierarchyTree'

export default HierarchyTree
