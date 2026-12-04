import React from 'react'
import './Chip.css'
import type { StatusColor } from './statusColors'

export type ChipVariant = StatusColor
export type ChipForm = 'default' | 'id-tag' | 'version' | 'env' | 'inferred'

export interface ChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: ChipVariant
  form?: ChipForm
  /** Leading status dot on the default form. Defaults to true; set false for plain labels such as kinds and domains. */
  dot?: boolean
  children: React.ReactNode
}

export const Chip = React.forwardRef<HTMLSpanElement, ChipProps>(
  ({ variant = 'neutral', form = 'default', dot = true, className = '', children, ...props }, ref) => {
    const classNames = [
      'chip',
      `chip--${form}`,
      form === 'default' && `chip--${variant}`,
      className,
    ]
      .filter(Boolean)
      .join(' ')

    return (
      <span
        ref={ref}
        className={classNames}
        {...props}
      >
        {form === 'default' && dot && <span className="chip__dot" />}
        {form === 'env' && <span className="chip__dot chip__dot--env" />}
        {children}
      </span>
    )
  }
)

Chip.displayName = 'Chip'

export default Chip
