import React from 'react'
import { Select } from './Select'
import './Field.css'

export interface FieldProps extends React.HTMLAttributes<HTMLDivElement> {
  label?: React.ReactNode
  /** The control's `id`, which the label points at. Default: the child's own `id`, else a generated one. */
  htmlFor?: string
  required?: boolean
  disabled?: boolean
  error?: React.ReactNode
  /** The error's `id`, which the control's `aria-describedby` names. Default: generated. */
  errorId?: string
  hint?: React.ReactNode
  /**
   * The control. A single element child gets `id`, `aria-describedby` (the hint and the error),
   * `aria-invalid` (with an `error`) and `aria-required` (with `required`); a prop the control sets
   * itself wins, and its own `aria-describedby` is kept ahead of Field's. Any other children are
   * drawn as they are, and are linked by `htmlFor` and `errorId` alone.
   */
  children: React.ReactNode
}

interface ControlProps {
  id?: string
  'aria-describedby'?: string
  'aria-invalid'?: React.AriaAttributes['aria-invalid']
  'aria-required'?: React.AriaAttributes['aria-required']
}

export const Field = React.forwardRef<HTMLDivElement, FieldProps>(
  ({ label, htmlFor, required = false, disabled = false, error, errorId, hint, children, className = '', ...props }, ref) => {
    const classNames = ['field', disabled ? 'field--disabled' : '', className].filter(Boolean).join(' ')

    const generatedId = React.useId()
    const control = React.isValidElement<ControlProps>(children) && children.type !== React.Fragment ? children : null
    const controlId = htmlFor ?? control?.props.id ?? (control ? `${generatedId}-control` : undefined)
    const hintId = `${generatedId}-hint`
    const errorElementId = errorId ?? `${generatedId}-error`

    const describedBy = [control?.props['aria-describedby'], hint ? hintId : undefined, error ? errorElementId : undefined]
      .filter(Boolean)
      .join(' ')

    // A Select's trigger is a button, which cannot be `aria-invalid` or `aria-required` (#690): it gets
    // the id and description only, and keeps its own `error` and `required` props for the rest.
    const linked = control
      ? React.cloneElement(control, {
          id: controlId,
          'aria-describedby': describedBy || undefined,
          ...(control.type === Select
            ? {}
            : {
                'aria-invalid': control.props['aria-invalid'] ?? (error ? true : undefined),
                'aria-required': control.props['aria-required'] ?? (required ? true : undefined),
              }),
        })
      : children

    return (
      <div ref={ref} className={classNames} {...props}>
        {(label || hint) && (
          <div className="field__header">
            {label && (
              <label className="field__label" htmlFor={controlId}>
                <span>{label}</span>
                {required && (
                  <span className="field__required" aria-hidden="true">
                    *
                  </span>
                )}
              </label>
            )}
            {hint && (
              <span className="field__hint" id={hintId}>
                {hint}
              </span>
            )}
          </div>
        )}
        <div className="field__input">{linked}</div>
        {error && (
          <div className="field__error" id={errorElementId} aria-live="polite">
            {error}
          </div>
        )}
      </div>
    )
  }
)

Field.displayName = 'Field'

export default Field
