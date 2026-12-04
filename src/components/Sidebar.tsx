import React, { useState } from 'react'
import { Icon, type IconName } from './Icon'
import { AppTitle, type AppTitleProps } from './AppTitle'
import { isPlainLinkClick } from '../utils/linkClick'
import { useControllable } from '../hooks/useControllable'
import './Sidebar.css'

/** Extra `data-*` attributes for a Sidebar row, such as `{ 'data-testid': 'nav-home' }`. */
export type SidebarItemAttributes = { [K in `data-${string}`]?: string | number | boolean }

export interface SidebarItem {
  id: string
  label: string
  /** `'status'` makes the row a line of status text, not an item: `label` is the text ("Loading…",
   *  "Could not load the model"), shown in a polite `role="status"` region, with no icon, count,
   *  chevron or click. `children` are ignored; `title`, `ariaLabel` and `attributes` still apply.
   *  Default `'item'`. Hidden while the sidebar is collapsed. */
  kind?: 'item' | 'status'
  /** Shown on top-level items only. */
  icon?: IconName
  count?: number
  /** Render the item as a link (`<a href>`) instead of a button. A plain click calls
   *  `onSelectItem`, then the browser follows the link (unless the callback calls
   *  `event.preventDefault()`, e.g. to route client-side); a modifier or middle click doesn't call it.
   *  On an item with `children`, the label is the link and the chevron is a separate button that
   *  expands and collapses them; without `href`, the whole item is that button. */
  href?: string
  /** A parent without `href` that also selects: clicking its label calls `onSelectItem` (and
   *  `activeItemId` can highlight it), and its chevron, a separate button, expands and collapses
   *  the children. Without it, a parent without `href` is only the toggle. A parent with `href`
   *  already works this way. No effect on an item without `children`. */
  selectable?: boolean
  /** Tooltip for the row. Defaults to `label` while the sidebar is collapsed, otherwise none. */
  title?: string
  /** Accessible name for the row, when it should say more than `label` ("Containers, 3 parts").
   *  The expand/collapse button of a selectable or link parent keeps naming the `label`. */
  ariaLabel?: string
  /** `data-*` attributes set on the row's link or button (on a status row, its text element). */
  attributes?: SidebarItemAttributes
  /** Items nested under this one, to any depth. Each level is indented one step further. */
  children?: SidebarItem[]
}

export interface SidebarSection {
  /** Mono uppercase eyebrow above the items. Leave it out for a section with no heading. */
  title?: string
  items: SidebarItem[]
}

export interface SidebarProps extends React.HTMLAttributes<HTMLDivElement> {
  sections: SidebarSection[]
  activeItemId?: string
  /** Controlled collapsed state. When provided, the sidebar reflects it and reports toggles via
   *  `onCollapse`; when omitted, the sidebar keeps its own state (seeded from `defaultCollapsed`). */
  collapsed?: boolean
  /** Initial collapsed state when `collapsed` is not provided (uncontrolled). Default `false`. */
  defaultCollapsed?: boolean
  /** Called with the next collapsed state on every toggle, controlled or not. */
  onCollapse?: (collapsed: boolean) => void
  /** Called with the item's id and the click. For a link item it runs on plain clicks only (not
   *  cmd/ctrl/shift/alt or middle clicks, or ones already `preventDefault`ed); call
   *  `event.preventDefault()` to stop the browser following the link, e.g. to route client-side. */
  onSelectItem?: (itemId: string, event: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>) => void
  /** Ids of parent items expanded on first render (uncontrolled). */
  defaultExpandedIds?: string[]
  /** Controlled expansion. When provided, the component reflects this set and
   *  reports changes via onExpandedChange instead of managing its own state. */
  expandedIds?: string[]
  onExpandedChange?: (ids: string[]) => void
  /** Show the built-in collapse toggle. Ignored when `appTitle` is provided —
   *  in that case the toggle is rendered inside the AppTitle action slot. */
  showCollapseToggle?: boolean
  /** Render an AppTitle as the sidebar header. The collapse toggle is wired
   *  into its `action` slot so the caret sits to the right of the title. */
  appTitle?: AppTitleProps
  /** Optional content rendered at the bottom of the sidebar (e.g. user identity). */
  footer?: React.ReactNode
}

export const Sidebar = React.forwardRef<HTMLDivElement, SidebarProps>(
  (
    {
      sections,
      activeItemId,
      collapsed: collapsedProp,
      defaultCollapsed = false,
      onCollapse,
      onSelectItem,
      defaultExpandedIds,
      expandedIds,
      onExpandedChange,
      showCollapseToggle = true,
      appTitle,
      footer,
      className = '',
      ...props
    },
    ref
  ) => {
    const [collapsed, setCollapsed] = useControllable<boolean>(collapsedProp, defaultCollapsed, onCollapse)
    const isControlled = expandedIds !== undefined
    const [internalExpanded, setInternalExpanded] = useState<Set<string>>(
      () => new Set(defaultExpandedIds)
    )
    const expandedItems = isControlled ? new Set(expandedIds) : internalExpanded

    const toggleExpanded = (id: string) => {
      const next = new Set(expandedItems)
      if (next.has(id)) {
        next.delete(id)
      } else {
        next.add(id)
      }
      if (!isControlled) {
        setInternalExpanded(next)
      }
      onExpandedChange?.(Array.from(next))
    }

    const renderItem = (item: SidebarItem, depth: number): React.ReactNode => {
      // Collapsed, the sidebar shows the top level only, as icons.
      if (collapsed && depth > 0) return null
      if (item.kind === 'status') {
        if (collapsed) return null
        return (
          <div
            key={item.id}
            role="status"
            className={['sidebar__status', depth > 0 && 'sidebar__status--child', depth > 1 && 'sidebar__status--nested']
              .filter(Boolean)
              .join(' ')}
            style={depth > 1 ? ({ '--sidebar-depth': depth - 1 } as React.CSSProperties) : undefined}
            title={item.title}
            aria-label={item.ariaLabel}
            {...item.attributes}
          >
            {item.label}
          </div>
        )
      }
      const hasChildren = !!item.children && item.children.length > 0
      const isExpanded = expandedItems.has(item.id)
      const isActive = activeItemId === item.id
      const isLink = item.href !== undefined
      // A parent that selects as well as toggles (a link, or `selectable`): its chevron is its own button.
      const selectsParent = hasChildren && !!item.selectable
      const splitToggle = hasChildren && (isLink || !!item.selectable) && !collapsed

      const chevron = (
        <Icon
          name="chevronRight"
          size={14}
          className={`sidebar__item-chevron ${isExpanded ? 'sidebar__item-chevron--open' : ''}`}
        />
      )
      const itemContent = (
        <>
          {depth === 0 && item.icon && (
            <Icon name={item.icon} size={18} className="sidebar__item-icon" />
          )}
          {!collapsed && <span className="sidebar__item-label">{item.label}</span>}
          {!collapsed && item.count !== undefined && (
            <span className="sidebar__item-count">{item.count}</span>
          )}
          {!collapsed && hasChildren && !splitToggle && chevron}
        </>
      )
      const itemClassName = [
        'sidebar__item',
        depth > 0 && 'sidebar__item--child',
        depth > 1 && 'sidebar__item--nested',
        splitToggle && 'sidebar__item--with-toggle',
        isActive && 'sidebar__item--active',
      ]
        .filter(Boolean)
        .join(' ')
      // Depth 1 keeps its fixed indent; each level below adds one step (Sidebar.css).
      const depthStyle = depth > 1 ? ({ '--sidebar-depth': depth - 1 } as React.CSSProperties) : undefined
      const common = {
        className: itemClassName,
        style: depthStyle,
        title: item.title ?? (collapsed ? item.label : undefined),
        'aria-current': isActive ? ('page' as const) : undefined,
        'aria-label': item.ariaLabel,
        ...item.attributes,
      }

      const element =
        isLink && (!hasChildren || splitToggle) ? (
          <a
            href={item.href}
            {...common}
            onClick={(event) => {
              if (isPlainLinkClick(event)) onSelectItem?.(item.id, event)
            }}
          >
            {itemContent}
          </a>
        ) : (
          <button
            type="button"
            {...common}
            onClick={(event) => {
              if (hasChildren && !selectsParent) toggleExpanded(item.id)
              else onSelectItem?.(item.id, event)
            }}
            aria-expanded={hasChildren && !selectsParent ? isExpanded : undefined}
          >
            {itemContent}
          </button>
        )

      return (
        <React.Fragment key={item.id}>
          {splitToggle ? (
            <div className="sidebar__row">
              {element}
              <button
                type="button"
                className="sidebar__item-toggle"
                onClick={() => toggleExpanded(item.id)}
                aria-expanded={isExpanded}
                aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${item.label}`}
              >
                {chevron}
              </button>
            </div>
          ) : (
            element
          )}
          {hasChildren && isExpanded && item.children!.map(child => renderItem(child, depth + 1))}
        </React.Fragment>
      )
    }

    const classNames = [
      'sidebar',
      collapsed && 'sidebar--collapsed',
      className
    ]
      .filter(Boolean)
      .join(' ')

    const collapseButton = (
      <button
        type="button"
        className="sidebar__toggle"
        onClick={() => setCollapsed(!collapsed)}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={16} />
      </button>
    )

    return (
      <div ref={ref} className={classNames} {...props}>
        {appTitle ? (
          <>
            <AppTitle
              {...appTitle}
              collapsed={collapsed}
              action={collapsed ? appTitle.action : (appTitle.action ?? (showCollapseToggle ? collapseButton : undefined))}
            />
            {collapsed && showCollapseToggle && collapseButton}
          </>
        ) : (
          showCollapseToggle && collapseButton
        )}

        <nav className="sidebar__nav" aria-label="Sidebar navigation">
          {sections.map((section, index) => (
            <div key={section.title ?? `section-${index}`} className="sidebar__section">
              {!collapsed && section.title && <div className="sidebar__section-title">{section.title}</div>}
              <div className="sidebar__items">
                {section.items.map(item => renderItem(item, 0))}
              </div>
            </div>
          ))}
        </nav>
        {footer && (
          <div className="sidebar__footer">{footer}</div>
        )}
      </div>
    )
  }
)

Sidebar.displayName = 'Sidebar'

export default Sidebar
