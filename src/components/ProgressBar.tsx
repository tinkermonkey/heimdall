import React from 'react'
import './ProgressBar.css'
import type { StatusColor } from './statusColors'

export type ProgressBarColor = StatusColor

export interface ProgressBarProps extends React.HTMLAttributes<HTMLDivElement> {
  percent: number
  color?: ProgressBarColor
  height?: number
  /** Accessible name of the bar (aria-label); also drawn above the bar when `showLabel` is set. */
  label?: string
  /** Draws `label` above the bar as a mono eyebrow. Off by default. */
  showLabel?: boolean
}

export const ProgressBar = React.forwardRef<HTMLDivElement, ProgressBarProps>(
  ({ percent, color = 'emerald', height = 6, label, showLabel = false, className = '', ...rest }, ref) => {
    const clampedPercent = Number.isNaN(percent) ? 0 : Math.min(Math.max(percent, 0), 100)
    const colorClass = `progress-bar--${color}`

    const bar = (
      <div
        ref={ref}
        className={`progress-bar ${colorClass} ${className}`.trim()}
        style={{ height: `${height}px` }}
        role="progressbar"
        aria-valuenow={clampedPercent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={label}
        {...rest}
      >
        <div className="progress-bar__fill" style={{ width: `${clampedPercent}%` }} />
      </div>
    )

    if (!showLabel || !label) return bar

    return (
      <div className="progress-bar-field">
        <div className="progress-bar__label" aria-hidden="true">
          {label}
        </div>
        {bar}
      </div>
    )
  }
)

ProgressBar.displayName = 'ProgressBar'

export default ProgressBar
