import React from 'react'
import { Icon } from './Icon'
import './Button.css'

export type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger' | 'link'
export type Size = 'sm' | 'md'

interface ButtonOwnProps {
  variant?: Variant
  size?: Size
  icon?: boolean
  /**
   * Work is under way: a spinner takes the label's place (the label keeps its width, so the button
   * does not change size), `aria-busy` and `aria-disabled` are set, and a click does nothing (the
   * button stays focusable, so focus is not lost when it starts loading). A link also leaves the tab
   * order and loses its `href`, so it cannot be followed by any route. `disabled` still wins.
   */
  loading?: boolean
  children: React.ReactNode
}

/** A button that is a `<button>` (no `href`). */
export interface ButtonProps extends ButtonOwnProps, Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, keyof ButtonOwnProps> {
  href?: undefined
}

/**
 * A button that is a link: with `href` it renders `<a href>` with the same classes, variants and
 * sizes. `onClick` is the anchor's own (it sees every click, modifier clicks included); an app that
 * routes client-side calls `preventDefault` there after `isPlainLinkClick`. With `disabled` (or
 * `loading`) the link is `aria-disabled`, leaves the tab order and cannot be followed: it has no
 * `href`, so a middle click or "open in new tab" has nothing to open.
 */
export interface ButtonLinkProps extends ButtonOwnProps, Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, keyof ButtonOwnProps> {
  href: string
  disabled?: boolean
}

export type ButtonAnyProps = ButtonProps | ButtonLinkProps

export const Button = React.forwardRef<HTMLButtonElement | HTMLAnchorElement, ButtonAnyProps>(
  ({ variant = 'primary', size = 'md', icon, loading = false, className = '', ...props }, ref) => {
    const classNames = [
      'btn',
      `btn--${variant}`,
      `btn--${size}`,
      icon ? 'btn--icon' : '',
      loading ? 'btn--loading' : '',
      className,
    ]
      .filter(Boolean)
      .join(' ')

    // While loading the spinner is drawn over the label, which stays in place (and keeps the width).
    const wrap = (children: React.ReactNode) =>
      loading ? (
        <>
          <span className="btn__spinner" aria-hidden="true">
            <Icon name="spinner" size={14} spin />
          </span>
          <span className="btn__content">{children}</span>
        </>
      ) : (
        children
      )

    if (props.href !== undefined) {
      const { disabled, onClick, tabIndex, href, children, ...anchorProps } = props as Omit<ButtonLinkProps, keyof ButtonOwnProps | 'className'> &
        Pick<ButtonOwnProps, 'children'>
      const inactive = disabled || loading
      return (
        <a
          ref={ref as React.Ref<HTMLAnchorElement>}
          className={classNames}
          // An inactive link has no `href`, so nothing can open it (middle click, "open in new tab");
          // `role="link"` keeps it a link for assistive technology.
          href={inactive ? undefined : href}
          role={inactive ? 'link' : undefined}
          aria-disabled={inactive ? true : undefined}
          aria-busy={loading ? true : undefined}
          tabIndex={inactive ? -1 : tabIndex}
          onClick={(event) => {
            if (inactive) {
              event.preventDefault()
              return
            }
            onClick?.(event)
          }}
          {...anchorProps}
        >
          {wrap(children)}
        </a>
      )
    }

    const { disabled, type = 'button', onClick, children, ...buttonProps } = props as Omit<ButtonProps, keyof ButtonOwnProps | 'className'> &
      Pick<ButtonOwnProps, 'children'>
    return (
      <button
        ref={ref as React.Ref<HTMLButtonElement>}
        type={type} // eslint-disable-line react/button-has-type
        disabled={disabled}
        aria-disabled={loading && !disabled ? true : undefined}
        aria-busy={loading ? true : undefined}
        className={classNames}
        // aria-disabled does not stop a click (nor a form submit), so a loading button stops it here.
        onClick={loading ? (event) => event.preventDefault() : onClick}
        {...buttonProps}
      >
        {wrap(children)}
      </button>
    )
  }
)

Button.displayName = 'Button'

export default Button
