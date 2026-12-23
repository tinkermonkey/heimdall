import React from 'react'
import './LineageRail.css'
import { Icon, type IconName } from './Icon'
import { Chip, type ChipVariant } from './Chip'
import { isPlainLinkClick } from '../utils/linkClick'

/** Extra attributes for a node, such as `{ 'data-testid': 'node-a', 'aria-describedby': 'why' }`. */
export type LineageNodeAttributes = {
  [K in `data-${string}` | `aria-${string}`]?: string | number | boolean
}

export interface LineageNode {
  icon?: IconName
  label: string
  /** Called when the node is activated. For a node with `href`, plain clicks only (a modifier or
   *  middle click opens the link in a new tab); call `event.preventDefault()` to stop the browser
   *  following the link, e.g. to route client-side. Keyboard activation of a node without `href`
   *  calls it with no event. */
  onClick?: (event?: React.MouseEvent<HTMLElement>) => void
  /** Render the node as a link: an `<a href>` inside the chip, so it opens in a new tab and shows
   *  its address. */
  href?: string
  /** A tone from Chip's variants, such as `amber` for an open item. `neutral` (the default) keeps
   *  the rail's own look, including the head node's tint; any other tone replaces it. */
  variant?: ChipVariant
  /** `data-*` and `aria-*` attributes, set on the node's link, or on the chip for a node without
   *  `href`. */
  attributes?: LineageNodeAttributes
}

export interface LineageRailProps extends React.HTMLAttributes<HTMLDivElement> {
  nodes: LineageNode[]
  wrap?: boolean
  'aria-label'?: string
}

export const LineageRail = React.forwardRef<HTMLDivElement, LineageRailProps>(
  ({ nodes, wrap = false, className = '', 'aria-label': ariaLabel, ...props }, ref) => {
    if (nodes.length === 0) return null

    const containerClass = [
      'lineage-rail',
      wrap && 'lineage-rail--wrap',
      className,
    ]
      .filter(Boolean)
      .join(' ')

    const label = ariaLabel || `Lineage: ${nodes.map((n) => n.label).join(' → ')}`

    return (
      <div ref={ref} className={containerClass} role="list" aria-label={label} {...props}>
        {nodes.map((node, index) => {
          const isHead = index === 0

          return (
            <React.Fragment key={`${node.label}-${index}`}>
              {index > 0 && (
                <span className="lineage-rail__arrow" aria-hidden="true">
                  →
                </span>
              )}
              <LineageNodeElement node={node} isHead={isHead} />
            </React.Fragment>
          )
        })}
      </div>
    )
  }
)

LineageRail.displayName = 'LineageRail'

interface LineageNodeElementProps {
  node: LineageNode
  isHead: boolean
}

const LineageNodeElement: React.FC<LineageNodeElementProps> = ({ node, isHead }) => {
  const isLink = node.href !== undefined
  const tone = node.variant && node.variant !== 'neutral' ? node.variant : undefined
  const chipClasses = [
    'lineage-rail__node',
    (node.onClick || isLink) && 'lineage-rail__node--interactive',
    isLink && 'lineage-rail__node--link',
    tone && `lineage-rail__node--tone-${tone}`,
    isHead && 'lineage-rail__node--head',
  ]
    .filter(Boolean)
    .join(' ')

  const content = (
    <>
      {node.icon && <Icon name={node.icon} size={14} />}
      <span className="lineage-rail__label">{node.label}</span>
    </>
  )

  if (isLink) {
    return (
      <Chip className={chipClasses} variant={node.variant} role="listitem" aria-current={isHead ? 'step' : undefined}>
        <a
          className="lineage-rail__link"
          href={node.href}
          {...node.attributes}
          onClick={(event) => {
            if (isPlainLinkClick(event)) node.onClick?.(event)
          }}
        >
          {content}
        </a>
      </Chip>
    )
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && node.onClick) {
      e.preventDefault()
      node.onClick()
    }
  }

  return (
    <Chip
      className={chipClasses}
      variant={node.variant}
      role="listitem"
      aria-current={isHead ? 'step' : undefined}
      {...node.attributes}
      // Capture phase: a Chip given `onClick` becomes a <button>, and this node stays a span chip
      // (role listitem, tabIndex, key handler). Nothing inside it handles clicks, so capture is the same.
      onClickCapture={node.onClick}
      onKeyDown={node.onClick ? handleKeyDown : undefined}
      tabIndex={node.onClick ? 0 : undefined}
    >
      {content}
    </Chip>
  )
}

export default LineageRail
