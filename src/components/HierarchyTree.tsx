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
 * row; Enter and Space select. The app keeps the rows, their expanded state and any lazy loading.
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

    // The tab stop is the row that last had focus; when there is none, or it left the tree (its parent
    // closed), the selected row, else the first.
    React.useEffect(() => {
      const root = rootRef.current
      if (!root) return
      const items = itemsOf(root)
      if (items.length === 0 || items.some((el) => el.dataset.hierarchyId === activeId)) return
      const pick = items.find((el) => el.getAttribute('aria-selected') === 'true') ?? items[0]
      setActiveId(pick.dataset.hierarchyId ?? null)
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
      if (!action) return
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
