import React from 'react'
import './ShellLayout.css'

export interface ShellPageProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * `'scroll'` (default): an ordinary block in ShellLayout's padded canvas; the window scrolls.
   * `'fill'`: the shell is exactly the window tall and the page fills the canvas edge to edge, with no
   * padding beyond the device's safe-area insets (0 without `viewport-fit=cover`), so the page's own regions scroll (`flex: 1; min-height: 0` on each). Must be a direct child
   * of `ShellLayout`.
   */
  mode?: 'scroll' | 'fill'
}

/**
 * A page inside ShellLayout, declaring how it sits in the canvas. The page declares its own mode, so a
 * route change flips it with no prop on the shell, and no app has to select `.shell-layout__*`.
 */
export const ShellPage = React.forwardRef<HTMLDivElement, ShellPageProps>(
  ({ mode = 'scroll', className = '', ...props }, ref) => {
    const classNames = ['shell-page', mode === 'fill' && 'shell-page--fill', className].filter(Boolean).join(' ')
    return <div ref={ref} className={classNames} data-mode={mode} {...props} />
  }
)

ShellPage.displayName = 'ShellPage'

export default ShellPage
