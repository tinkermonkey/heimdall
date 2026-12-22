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

const idOf = (el: HTMLElement) => el.dataset.hierarchyId ?? ''

/**
 * Where focus goes when the row that had it has left the tree: the row that took its place (a row that was
 * not in the tree before, the first one loaded in place of a "+ N more" row), else the row above it, else
 * `undefined` (the caller falls back to the selected row, else the first). `before` is the rows' ids at the
 * last commit, top to bottom, and `items` the rows now.
 */
function rowInPlaceOf(removedId: string, before: readonly string[], items: readonly HTMLElement[]): HTMLElement | undefined {
  const was = before.indexOf(removedId)
  if (was < 0) return undefined
  // The nearest row above the removed one that is still in the tree; the removed row's place follows it.
  let above = -1
  for (let i = was - 1; i >= 0 && above < 0; i--) above = items.findIndex((el) => idOf(el) === before[i])
  const replacement = items[above + 1]
  return replacement && !before.includes(idOf(replacement)) ? replacement : items[above]
}

/**
 * The container for `HierarchyRow`s, an ARIA tree. Its rows are treeitems and focus is a roving
 * tabindex (one tab stop). Up and Down move between rows, Right opens a closed row or steps into its
 * first child, Left closes an open row or goes to its parent, Home and End jump to the first and last
 * row; Enter and Space select (Space on a row with no `onSelect` still does not scroll the page). The
 * app keeps the rows, their expanded state and any lazy loading. When the row that has focus leaves
 * the tree (Enter on "+ N more" swaps it for the loaded rows, or its parent closes) and the tree
 * re-renders for it (keep that state in a parent of the tree), the tab stop and focus move to the row
 * that took its place (the first loaded row), else the row above it, else the selected row, else the
 * first. Focus that was outside the tree is left alone, and the tab stop goes to the selected row,
 * else the first.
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
    // The rows' ids at the last commit, to find where a row that left stood.
    const rowIds = React.useRef<string[]>([])

    // The tab stop is the row that last had focus; when there is none, or it left the tree (its "+ N more"
    // row was replaced, or its parent closed), it goes to the selected row, else the first. Focus that
    // was in the tree follows the tab stop, which then goes to the row in the removed row's place, else
    // the row above it, before the selected-or-first rule.
    React.useEffect(() => {
      const root = rootRef.current
      if (!root) return
      const items = itemsOf(root)
      if (items.length === 0 || items.some((el) => idOf(el) === activeId)) return
      const takeFocus = focusWasInside.current && !root.contains(document.activeElement)
      const pick =
        (takeFocus && activeId !== null ? rowInPlaceOf(activeId, rowIds.current, items) : undefined) ??
        items.find((el) => el.getAttribute('aria-selected') === 'true') ??
        items[0]
      if (takeFocus) restoreFocus.current = true
      setActiveId(idOf(pick) || null)
    })
    React.useEffect(() => {
      const root = rootRef.current
      if (!restoreFocus.current || !root || activeId === null) return
      const row = itemsOf(root).find((el) => idOf(el) === activeId)
      if (!row) return
      restoreFocus.current = false
      row.focus()
    })
    React.useEffect(() => {
      const root = rootRef.current
      if (root) rowIds.current = itemsOf(root).map(idOf)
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
