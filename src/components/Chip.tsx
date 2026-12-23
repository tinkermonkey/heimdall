import React from 'react'
import './Chip.css'
import type { StatusColor } from './statusColors'

export type ChipVariant = StatusColor
export type ChipForm = 'default' | 'id-tag' | 'version' | 'env' | 'inferred'

export interface ChipProps extends Omit<React.HTMLAttributes<HTMLElement>, 'onClick'> {
  variant?: ChipVariant
  form?: ChipForm
  /** Leading status dot on the default form. Defaults to true; set false for plain labels such as kinds and domains. */
  dot?: boolean
  /** Draws an amber border, to mark one chip among several (a best guess). Works on either element. */
  accent?: boolean
  /**
   * Makes the chip pressable: it renders a `<button type="button">` with hover, focus-visible and
   * disabled states. Without it the chip is a `<span>`, as always.
   */
  onClick?: React.MouseEventHandler<HTMLElement>
  /** Blocks `onClick` and fades the chip. Only has an effect with `onClick`; a `<span>` has no disabled state. */
  disabled?: boolean
  children: React.ReactNode
}

export const Chip = React.forwardRef<HTMLElement, ChipProps>(
  (
    { variant = 'neutral', form = 'default', dot = true, accent = false, onClick, disabled, className = '', children, ...props },
    ref
  ) => {
    const pressable = onClick !== undefined
    const classNames = [
      'chip',
      `chip--${form}`,
      form === 'default' && `chip--${variant}`,
      accent && 'chip--accent',
      pressable && 'chip--pressable',
      className,
    ]
      .filter(Boolean)
      .join(' ')

    const content = (
      <>
        {form === 'default' && dot && <span className="chip__dot" />}
        {form === 'env' && <span className="chip__dot chip__dot--env" />}
        {children}
      </>
    )

    if (pressable) {
      return (
        <button
          ref={ref as React.Ref<HTMLButtonElement>}
          type="button"
          className={classNames}
          disabled={disabled}
          onClick={onClick}
          {...props}
        >
          {content}
        </button>
      )
    }

    return (
      <span ref={ref as React.Ref<HTMLSpanElement>} className={classNames} {...props}>
        {content}
      </span>
    )
  }
)

Chip.displayName = 'Chip'

export default Chip
