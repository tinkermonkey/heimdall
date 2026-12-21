import React from 'react'
import './Button.css'

export type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'link'
export type Size = 'sm' | 'md'

interface ButtonOwnProps {
  variant?: Variant
  size?: Size
  icon?: boolean
  children: React.ReactNode
}

/** A button that is a `<button>` (no `href`). */
export interface ButtonProps extends ButtonOwnProps, Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, keyof ButtonOwnProps> {
  href?: undefined
}

/**
 * A button that is a link: with `href` it renders `<a href>` with the same classes, variants and
 * sizes. `onClick` is the anchor's own (it sees every click, modifier clicks included); an app that
 * routes client-side calls `preventDefault` there after `isPlainLinkClick`. With `disabled` the
 * link is `aria-disabled`, leaves the tab order and does not navigate.
 */
export interface ButtonLinkProps extends ButtonOwnProps, Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, keyof ButtonOwnProps> {
  href: string
  disabled?: boolean
}

export type ButtonAnyProps = ButtonProps | ButtonLinkProps

export const Button = React.forwardRef<HTMLButtonElement | HTMLAnchorElement, ButtonAnyProps>(
  ({ variant = 'primary', size = 'md', icon, className = '', ...props }, ref) => {
    const classNames = [
      'btn',
      `btn--${variant}`,
      `btn--${size}`,
      icon ? 'btn--icon' : '',
      className,
    ]
      .filter(Boolean)
      .join(' ')

    if (props.href !== undefined) {
      const { disabled, onClick, tabIndex, ...anchorProps } = props as Omit<ButtonLinkProps, keyof ButtonOwnProps | 'className'>
      return (
        <a
          ref={ref as React.Ref<HTMLAnchorElement>}
          className={classNames}
          aria-disabled={disabled ? true : undefined}
          tabIndex={disabled ? -1 : tabIndex}
          onClick={(event) => {
            if (disabled) {
              event.preventDefault()
              return
            }
            onClick?.(event)
          }}
          {...anchorProps}
        />
      )
    }

    const { disabled, type = 'button', ...buttonProps } = props as Omit<ButtonProps, keyof ButtonOwnProps | 'className'>
    return (
      <button
        ref={ref as React.Ref<HTMLButtonElement>}
        type={type} // eslint-disable-line react/button-has-type
        disabled={disabled}
        className={classNames}
        {...buttonProps}
      />
    )
  }
)

Button.displayName = 'Button'

export default Button
