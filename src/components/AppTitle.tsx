import React from 'react'
import './AppTitle.css'

export interface AppTitleProps extends React.HTMLAttributes<HTMLDivElement> {
  title: string
  version?: string
  collapsed?: boolean
  /**
   * The app's own logo, drawn in the 28 px mark slot in place of the amber mark.
   * Sized to the slot by CSS; the slot is decorative (`aria-hidden`), so `title` names the app.
   */
  mark?: React.ReactNode
  /** Trailing slot in the brand row — e.g. a sidebar collapse toggle. */
  action?: React.ReactNode
}

/** The mark slot of the brand row: the app's own logo, or the amber mark. Shared with ShellLayout, which draws it alone when there is no sidebar. */
export function AppTitleMark({ mark }: { mark?: React.ReactNode }) {
  return (
    <div className={mark != null ? 'app-title__mark app-title__mark--custom' : 'app-title__mark'} aria-hidden="true">
      {mark}
    </div>
  )
}

export const AppTitle = React.forwardRef<HTMLDivElement, AppTitleProps>(
  ({ title, version, collapsed = false, mark, action, className = '', 'aria-label': ariaLabel, ...props }, ref) => {
    const classNames = [
      'app-title',
      collapsed && 'app-title--collapsed',
      className,
    ]
      .filter(Boolean)
      .join(' ')

    const computedLabel = ariaLabel ?? (version ? `${title} ${version}` : title)

    return (
      <div ref={ref} className={classNames} aria-label={computedLabel} role="banner" {...props}>
        <AppTitleMark mark={mark} />
        {!collapsed && (
          <div className="app-title__text">
            <div className="app-title__name">{title}</div>
            {version && <span className="app-title__version">{version}</span>}
          </div>
        )}
        {action && <div className="app-title__action">{action}</div>}
      </div>
    )
  }
)

AppTitle.displayName = 'AppTitle'

export default AppTitle
