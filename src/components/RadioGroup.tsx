import React from 'react'
import { useControllable } from '../hooks/useControllable'
import './RadioGroup.css'

export type RadioGroupOrientation = 'vertical' | 'horizontal'
export type RadioGroupVariant = 'default' | 'card'

export interface RadioGroupProps
  extends Omit<React.FieldsetHTMLAttributes<HTMLFieldSetElement>, 'onChange' | 'defaultValue' | 'value'> {
  /** The group's visible name, drawn as the `<legend>`. Without one, give the group an `aria-label`. */
  legend?: React.ReactNode
  /**
   * The selected option's `value` (controlled); pair it with `onValueChange`. `null` is controlled
   * with nothing selected, so a controlled group can go back to empty; `undefined` is uncontrolled,
   * and a group that goes from a string to `undefined` keeps its own state, not an empty one.
   */
  value?: string | null
  /** Initial selection when uncontrolled. */
  defaultValue?: string
  /** Called with the new option's `value` when the selection changes, by click or arrow key. */
  onValueChange?: (value: string) => void
  /** The shared `name` of the inputs, so a plain form submits the choice. Default: generated. */
  name?: string
  /** Draws the error state (rose borders). Content other than `true` is shown under the options and linked with `aria-describedby`. */
  error?: React.ReactNode
  /** Disables every option, through the `<fieldset>`. */
  disabled?: boolean
  /** Which way the options run. Default `vertical`. */
  orientation?: RadioGroupOrientation
  /** `card` draws each option as a bordered card that selects on a click anywhere in it. Default `default`. */
  variant?: RadioGroupVariant
  /** The `<Radio>` options. */
  children?: React.ReactNode
}

interface RadioGroupContextValue {
  name: string
  value: string | null
  disabled: boolean
  select: (value: string) => void
}

const RadioGroupContext = React.createContext<RadioGroupContextValue | null>(null)

/**
 * A choose-one group of native radio inputs in a `<fieldset>`. The options share one `name`, so the
 * browser does the keyboard work: Tab enters at the selected option (with none selected, at the first
 * option, and Shift+Tab at the last), and the arrow keys move to the next enabled option and select it. `value` / `onValueChange` /
 * `defaultValue` follow the state-prop rule; the group draws the legend, the error and the layout.
 */
export const RadioGroup = React.forwardRef<HTMLFieldSetElement, RadioGroupProps>(
  (
    {
      legend,
      value,
      defaultValue,
      onValueChange,
      name,
      error,
      disabled = false,
      orientation = 'vertical',
      variant = 'default',
      className = '',
      children,
      'aria-describedby': describedByProp,
      ...props
    },
    ref
  ) => {
    const generatedName = React.useId()
    const errorId = `${generatedName}-error`
    // `null` is a value: controlled with nothing selected. Only `undefined` leaves the group its own.
    const [current, select] = useControllable<string | null>(value, defaultValue ?? null, (next) => {
      if (next !== null) onValueChange?.(next)
    })

    const context = React.useMemo(
      () => ({ name: name ?? generatedName, value: current, disabled, select }),
      [name, generatedName, current, disabled, select]
    )

    const hasError = Boolean(error)
    const hasMessage = hasError && error !== true
    const classNames = [
      'radio-group',
      `radio-group--${orientation}`,
      variant === 'card' && 'radio-group--card',
      hasError && 'radio-group--error',
      disabled && 'radio-group--disabled',
      className,
    ]
      .filter(Boolean)
      .join(' ')

    return (
      <fieldset
        ref={ref}
        role="radiogroup"
        disabled={disabled}
        aria-invalid={hasError || undefined}
        {...props}
        aria-describedby={[describedByProp, hasMessage ? errorId : undefined].filter(Boolean).join(' ') || undefined}
        className={classNames}
      >
        {legend != null && legend !== false && <legend className="radio-group__legend">{legend}</legend>}
        <RadioGroupContext.Provider value={context}>
          <div className="radio-group__options">{children}</div>
        </RadioGroupContext.Provider>
        {hasMessage && (
          <div id={errorId} className="radio-group__error">
            {error}
          </div>
        )}
      </fieldset>
    )
  }
)

RadioGroup.displayName = 'RadioGroup'

export interface RadioProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'className' | 'children' | 'name' | 'checked' | 'defaultChecked' | 'onChange'> {
  /** What the group's `value` becomes when this option is selected. Also the value a plain form submits. */
  value: string
  /** The option's text; any content. Clicking it selects the option. Without one, give the input an `aria-label`. */
  label?: React.ReactNode
  /** A second line under the label; any content. Linked to the input with `aria-describedby`. */
  description?: React.ReactNode
  /** Disables this option; the group's `disabled` disables them all. */
  disabled?: boolean
  /** Class names for the wrapping `<label>`; every other prop and the ref go to the `<input>`, so `data-testid` lands there. */
  className?: string
}

/** One option of a `RadioGroup`. Must be rendered inside one. */
export const Radio = React.forwardRef<HTMLInputElement, RadioProps>(
  ({ value, label, description, disabled: ownDisabled = false, className = '', ...props }, ref) => {
    const group = React.useContext(RadioGroupContext)
    if (!group) throw new Error('Radio must be rendered inside a RadioGroup')

    const id = React.useId()
    const hasLabel = label != null && label !== false
    const hasDescription = description != null && description !== false
    const checked = group.value === value
    const disabled = group.disabled || ownDisabled
    const classNames = ['radio', checked && 'radio--on', disabled && 'radio--disabled', className].filter(Boolean).join(' ')

    return (
      <label className={classNames}>
        <input
          ref={ref}
          type="radio"
          className="radio__input"
          aria-labelledby={hasLabel ? `${id}-label` : undefined}
          aria-describedby={hasDescription ? `${id}-description` : undefined}
          {...props}
          name={group.name}
          value={value}
          checked={checked}
          disabled={disabled}
          onChange={() => group.select(value)}
        />
        {hasLabel && (
          <span id={`${id}-label`} className="radio__label">
            {label}
          </span>
        )}
        {hasDescription && (
          <span id={`${id}-description`} className="radio__description">
            {description}
          </span>
        )}
      </label>
    )
  }
)

Radio.displayName = 'Radio'

export default RadioGroup
