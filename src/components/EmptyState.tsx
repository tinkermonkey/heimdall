import React from 'react'
import './EmptyState.css'
import { Icon, type IconName } from './Icon'

export interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  /** An icon name, or an element drawn as the mark above the title. */
  icon?: IconName | React.ReactElement
  /** What is empty, in a few words: "No individuals match these filters." */
  title?: React.ReactNode
  /** One line on why, or what to do next. Nodes allowed. */
  description?: React.ReactNode
  /** What to do about it: a `Button`, or an `<a href>`. */
  action?: React.ReactNode
  /** A smaller form for a table cell or a panel. */
  compact?: boolean
}

/**
 * The empty slot of a list, table, panel or page: an optional icon, a title, a line of text and one
 * action, centred in the box that holds it. `role="status"` by default, which a screen reader may
 * announce when it appears; pass `role` to change that, or keep a persistent live region around the
 * slot when the announcement matters.
 */
export const EmptyState = React.forwardRef<HTMLDivElement, EmptyStateProps>(
  ({ icon, title, description, action, compact = false, className = '', ...props }, ref) => {
    const classNames = ['empty-state', compact && 'empty-state--compact', className].filter(Boolean).join(' ')
    return (
      <div ref={ref} className={classNames} role="status" {...props}>
        {icon != null && (
          <div className="empty-state__icon" aria-hidden="true">
            {typeof icon === 'string' ? <Icon name={icon} size={compact ? 16 : 20} /> : icon}
          </div>
        )}
        {title != null && <div className="empty-state__title">{title}</div>}
        {description != null && <div className="empty-state__description">{description}</div>}
        {action != null && <div className="empty-state__action">{action}</div>}
      </div>
    )
  }
)

EmptyState.displayName = 'EmptyState'

export default EmptyState
