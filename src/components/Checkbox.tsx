import React from 'react'
import './Checkbox.css'
import { TriState } from './TriState'

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'className' | 'children'> {
  /** Text drawn beside the box. Clicking it toggles the checkbox. Without one, give the box an `aria-label`. */
  label?: React.ReactNode
  /** Shows the dash instead of the tick, as for a "select all" over a partial selection. A click still toggles `checked`. */
  indeterminate?: boolean
  /** Class names for the wrapping `<label>`; every other prop and the ref go to the `<input>`. */
  className?: string
}

/**
 * A labelled checkbox. `checked` / `onChange` are the native input's (controlled), `defaultChecked`
 * leaves the state to the browser (uncontrolled); `onChange` takes the change event, as TriState does,
 * so `name`, `value` and `form` work in a plain form. It draws TriState's box.
 */
export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ label, indeterminate = false, disabled, className = '', ...props }, ref) => {
    const classNames = ['checkbox', disabled && 'checkbox--disabled', className].filter(Boolean).join(' ')
    return (
      <label className={classNames}>
        <TriState ref={ref} indeterminate={indeterminate} disabled={disabled} {...props} />
        {label != null && label !== false && <span className="checkbox__label">{label}</span>}
      </label>
    )
  }
)

Checkbox.displayName = 'Checkbox'

export default Checkbox
