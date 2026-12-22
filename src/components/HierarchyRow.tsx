import React from 'react'
import { Icon } from './Icon'
import { HierarchyTreeContext } from './hierarchyTreeContext'
import { useControllable } from '../hooks/useControllable'
import './HierarchyRow.css'

/** Any string. `taxonomy`, `scheme`, `class` and `individual` are the ones with a look of their own; another kind is drawn neutral. */
export type HierarchyKind = 'taxonomy' | 'scheme' | 'class' | 'individual' | (string & {})
export type HierarchyDomain = 'life' | 'climate' | 'software' | 'default' | (string & {})
/** A status colour for the swatch and the kind. */
export type HierarchyTone = 'amber' | 'cyan' | 'emerald' | 'rose' | 'violet' | 'neutral'

export interface HierarchyRowProps extends React.HTMLAttributes<HTMLDivElement> {
  depth?: number
  /** Colour of the swatch when there is no `tone`. Default `'default'`. */
  domain?: HierarchyDomain
  kind?: HierarchyKind
  label: string
  meta?: string
  description?: string
  selected?: boolean
  onSelect?: () => void
  showKind?: boolean
  /** Sets the swatch and the kind from a status colour, over `domain`. */
  tone?: HierarchyTone
  /** Draws a chevron and sets whether the row is open (controlled). A click on the chevron asks for the change with `onExpandedChange`; a click on the row only selects.
   *  The chevron is mouse-only (`aria-hidden`, no tab stop). In a `HierarchyTree` the Right and Left keys open and close the row; a row on its own has no key for it, so give the keyboard one. */
  expanded?: boolean
  /** Draws the chevron with the row open or closed to start, and keeps the state itself. */
  defaultExpanded?: boolean
  onExpandedChange?: (expanded: boolean) => void
  /** `'more'` is the dashed "+ N more" action row: no swatch, no kind, no chevron. */
  variant?: 'default' | 'more'
}

const domainColorMap: Record<string, string> = {
  life: 'var(--dom-life)',
  climate: 'var(--dom-climate)',
  software: 'var(--dom-software)',
  default: 'var(--dom-default)',
}

const toneVars: Record<HierarchyTone, { swatch: string; fg: string }> = {
  amber: { swatch: 'var(--status-amber)', fg: 'var(--semantic-amber-fg)' },
  cyan: { swatch: 'var(--status-cyan)', fg: 'var(--semantic-cyan-fg)' },
  emerald: { swatch: 'var(--status-emerald)', fg: 'var(--semantic-emerald-fg)' },
  rose: { swatch: 'var(--status-rose)', fg: 'var(--semantic-rose-fg)' },
  violet: { swatch: 'var(--status-violet)', fg: 'var(--semantic-violet-fg)' },
  neutral: { swatch: 'var(--status-neutral)', fg: 'var(--semantic-neutral-fg)' },
}

const KNOWN_KINDS = ['taxonomy', 'scheme', 'class', 'individual']

type RowStyle = React.CSSProperties & { '--hierarchy-depth': number; '--domain-color': string; '--tone-fg'?: string }

export const HierarchyRow = React.forwardRef<HTMLDivElement, HierarchyRowProps>(
  (
    {
      depth = 0,
      domain = 'default',
      kind,
      label,
      meta,
      description,
      selected = false,
      onSelect,
      showKind = true,
      tone,
      expanded,
      defaultExpanded,
      onExpandedChange,
      variant = 'default',
      className = '',
      onFocus,
      ...props
    },
    ref
  ) => {
    const tree = React.useContext(HierarchyTreeContext)
    const id = React.useId()
    const isMore = variant === 'more'
    const [open, setOpen] = useControllable<boolean | undefined>(expanded, defaultExpanded, (next) => onExpandedChange?.(next as boolean))
    const expandable = open !== undefined && !isMore
    const toneStyle = tone && toneVars[tone] ? toneVars[tone] : undefined
    const domainColor = toneStyle ? toneStyle.swatch : domainColorMap[domain] || domainColorMap.default
    const classNames = [
      'hierarchy-row',
      selected && 'selected',
      onSelect && 'interactive',
      isMore && 'hierarchy-row--more',
      kind && KNOWN_KINDS.includes(kind) && `hierarchy-row--${kind}`,
      toneStyle && 'hierarchy-row--toned',
      className,
    ]
      .filter(Boolean)
      .join(' ')

    const handleKeyDown = React.useCallback(
      (event: React.KeyboardEvent<HTMLDivElement>) => {
        if ((event.key === 'Enter' || event.key === ' ') && onSelect) {
          event.preventDefault()
          onSelect()
        }
      },
      [onSelect]
    )

    // In a HierarchyTree the row is a treeitem with the tree's roving tabindex; on its own it is a button.
    const inTree = tree !== null
    const role = inTree ? 'treeitem' : onSelect ? 'button' : undefined
    const tabIndex = inTree ? (tree.activeId === id ? 0 : -1) : onSelect ? 0 : undefined

    return (
      <div
        ref={ref}
        className={classNames}
        role={role}
        tabIndex={tabIndex}
        data-hierarchy-id={inTree ? id : undefined}
        aria-level={inTree ? depth + 1 : undefined}
        aria-expanded={expandable && role ? open : undefined}
        aria-selected={inTree && !isMore && (onSelect || selected) ? selected : undefined}
        aria-pressed={!inTree && onSelect ? selected : undefined}
        onClick={onSelect}
        onKeyDown={onSelect ? handleKeyDown : undefined}
        onFocus={(event) => {
          if (tree && event.target === event.currentTarget) tree.setActiveId(id)
          onFocus?.(event)
        }}
        style={{
          '--hierarchy-depth': depth,
          '--domain-color': domainColor,
          '--tone-fg': toneStyle?.fg,
        } as RowStyle}
        {...props}
      >
        <div className="hierarchy-row__left">
          {depth > 0 && <div className="hierarchy-row__connector" />}
          <div className="hierarchy-row__pill">
            {expandable && (
              <span
                className={'hierarchy-row__chevron' + (open ? ' hierarchy-row__chevron--open' : '')}
                aria-hidden="true"
                onClick={(event) => {
                  event.stopPropagation()
                  setOpen(!open)
                }}
              >
                <Icon name="chevronRight" size={12} />
              </span>
            )}
            {!isMore && <div className="hierarchy-row__swatch" />}
            {!isMore && showKind && kind && <span className="hierarchy-row__kind">{kind}</span>}
            <span className="hierarchy-row__label">{label}</span>
            {meta && <span className="hierarchy-row__meta">{meta}</span>}
          </div>
        </div>
        {description && (
          <div className="hierarchy-row__right">
            <span className="hierarchy-row__description">{description}</span>
          </div>
        )}
      </div>
    )
  }
)

HierarchyRow.displayName = 'HierarchyRow'

export default HierarchyRow
