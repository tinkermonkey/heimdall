import React from 'react'
import './ProgressBar.css'
import type { StatusColor } from './statusColors'

export type ProgressBarColor = StatusColor

interface ProgressBarBaseProps extends React.HTMLAttributes<HTMLDivElement> {
  color?: ProgressBarColor
  height?: number
  /** Accessible name of the bar (aria-label); also drawn above the bar when `showLabel` is set. */
  label?: string
  /** Draws `label` above the bar as a mono eyebrow. Off by default. */
  showLabel?: boolean
}

export type ProgressBarProps = ProgressBarBaseProps &
  (
    | {
        /** How far along the work is, 0 to 100. */
        percent: number
        indeterminate?: false
      }
    | {
        /**
         * For work of unknown length: the fill slides (and stops, shown still and dimmed, under `prefers-reduced-motion`), and the bar
         * has no `aria-valuenow`, `aria-valuemin` or `aria-valuemax` (ARIA asks for none when the value is
         * unknown) but `aria-busy`. Name it with `label`.
         */
        indeterminate: true
        percent?: never
      }
  )

export const ProgressBar = React.forwardRef<HTMLDivElement, ProgressBarProps>(
  ({ percent, indeterminate = false, color = 'emerald', height = 6, label, showLabel = false, className = '', ...rest }, ref) => {
    const clampedPercent = percent === undefined || Number.isNaN(percent) ? 0 : Math.min(Math.max(percent, 0), 100)
    const colorClass = `progress-bar--${color}`

    const bar = (
      <div
        ref={ref}
        className={['progress-bar', colorClass, indeterminate && 'progress-bar--indeterminate', className]
          .filter(Boolean)
          .join(' ')}
        style={{ height: `${height}px` }}
        role="progressbar"
        {...(indeterminate
          ? { 'aria-busy': true }
          : { 'aria-valuenow': clampedPercent, 'aria-valuemin': 0, 'aria-valuemax': 100 })}
        aria-label={label}
        {...rest}
      >
        <div className="progress-bar__fill" style={indeterminate ? undefined : { width: `${clampedPercent}%` }} />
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
