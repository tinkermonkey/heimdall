import React from 'react'
import './GraphNodeCard.css'

export interface GraphNodeCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  /** The card's heading. Wraps rather than truncating. */
  title: string
  /** A line under the title, in the mono eyebrow style (a kind, a technology). */
  subtitle?: string
  /** Wrapped body text under a divider. Omit for a title-only card. */
  body?: string
  /** Card width in px. The text wraps to it and the height follows. Default 220. */
  width?: number
  selected?: boolean
  /** Makes the card a focusable button: called on click and Enter or Space. Pass `renderNode`'s `props.onSelect` bound to the node id. */
  onSelect?: () => void
}

/** Default card width, in px. */
export const GRAPH_NODE_CARD_WIDTH = 220

/**
 * A titled card for `GraphCanvas` `renderNode`: a title, an optional subtitle and an optional
 * wrapped body. The width is fixed and the height follows the text, so GraphCanvas measures the
 * rendered card and every layout spaces it by its real size, never clipping or overlapping text.
 *
 * ```tsx
 * <GraphCanvas renderNode={(n) => <GraphNodeCard title={n.label} subtitle={n.kind} body={n.description} />} />
 * ```
 */
export const GraphNodeCard = React.forwardRef<HTMLDivElement, GraphNodeCardProps>(
  ({ title, subtitle, body, width = GRAPH_NODE_CARD_WIDTH, selected = false, onSelect, className = '', style, onClick, onKeyDown, ...props }, ref) => {
    const classNames = ['graph-node-card', selected ? 'graph-node-card--selected' : '', onSelect ? 'graph-node-card--interactive' : '', className].filter(Boolean).join(' ')
    return (
      <div
        ref={ref}
        className={classNames}
        style={{ width, ...style }}
        role={onSelect ? 'button' : undefined}
        tabIndex={onSelect ? 0 : undefined}
        aria-pressed={onSelect ? selected : undefined}
        onClick={(e) => {
          onClick?.(e)
          onSelect?.()
        }}
        onKeyDown={(e) => {
          onKeyDown?.(e)
          if (onSelect && !e.defaultPrevented && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            onSelect()
          }
        }}
        {...props}
      >
        <div className="graph-node-card__title">{title}</div>
        {subtitle && <div className="graph-node-card__subtitle">{subtitle}</div>}
        {body && <div className="graph-node-card__body">{body}</div>}
      </div>
    )
  },
)
GraphNodeCard.displayName = 'GraphNodeCard'
