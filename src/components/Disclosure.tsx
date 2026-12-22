import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Icon } from './Icon'
import './Disclosure.css'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

export interface DisclosureProps extends Omit<React.DetailsHTMLAttributes<HTMLDetailsElement>, 'open' | 'children'> {
  /** The always-visible row: any content. The browser makes it the control, so it is keyboard operable and announced as expanded or collapsed. */
  summary: React.ReactNode
  /** A tally in mono type beside the summary (`12`, `3 pairs`). */
  count?: React.ReactNode
  /** Controlled open state; pair with `onOpenChange`. */
  open?: boolean
  /** Initial open state when uncontrolled. Default: false. */
  defaultOpen?: boolean
  /** Called with the new state whenever it changes: a click or key on the summary, or the browser opening it for a find-in-page match. */
  onOpenChange?: (open: boolean) => void
  /** Render the children only while open (the content mounts on open and unmounts on close). Default: false. A closed section's text is then not findable. */
  lazy?: boolean
  /** `quiet`: no border or fill, a small muted summary. Default: the bordered card. */
  variant?: 'quiet'
  children?: React.ReactNode
}

/**
 * A section that opens and closes, built on the native `<details>` / `<summary>`: the keyboard,
 * the expanded state for assistive technology and find-in-page opening all come from the browser.
 * The chevron turns when it opens. Open state is `open` / `onOpenChange` (controlled) or
 * `defaultOpen` (uncontrolled); `onOpenChange` is called for every change, not only clicks.
 *
 * Not an accordion: sections open independently.
 */
export const Disclosure = React.forwardRef<HTMLDetailsElement, DisclosureProps>(
  (
    { summary, count, open: openProp, defaultOpen = false, onOpenChange, lazy = false, variant, className = '', onToggle, children, ...props },
    ref,
  ) => {
    const controlled = openProp !== undefined
    const [inner, setInner] = useState(defaultOpen)
    const open = controlled ? openProp : inner

    // The latest values, for the toggle handler (an event the browser fires after the fact).
    // The open state as last committed: set in a layout effect, so a render that never commits (an
    // interrupted transition) cannot leave it ahead of the element.
    const openRef = useRef(open)
    useIsomorphicLayoutEffect(() => {
      openRef.current = open
    })
    const onOpenChangeRef = useRef(onOpenChange)
    onOpenChangeRef.current = onOpenChange

    const handleToggle = useCallback(
      (event: React.SyntheticEvent<HTMLDetailsElement>) => {
        onToggle?.(event)
        const el = event.currentTarget
        // React setting `open` fires a toggle too; that is not a change to report.
        if (el.open === openRef.current) return
        if (controlled) {
          // The parent decides. Let its update commit now (React gives `toggle` a lower priority than a
          // click, so it would otherwise land later), then put the element back if it did not take it.
          const asked = el.open
          flushSync(() => onOpenChangeRef.current?.(asked))
          if (el.open !== openRef.current) el.open = openRef.current
        } else {
          setInner(el.open)
          onOpenChangeRef.current?.(el.open)
        }
      },
      [controlled, onToggle],
    )

    const classNames = ['disclosure', variant === 'quiet' && 'disclosure--quiet', className].filter(Boolean).join(' ')

    return (
      <details ref={ref} className={classNames} open={open} onToggle={handleToggle} {...props}>
        <summary className="disclosure__summary">
          <span className="disclosure__chevron">
            <Icon name="chevronRight" size={12} />
          </span>
          <span className="disclosure__label">{summary}</span>
          {count != null && count !== false && <span className="disclosure__count">{count}</span>}
        </summary>
        <div className="disclosure__body">{lazy && !open ? null : children}</div>
      </details>
    )
  },
)

Disclosure.displayName = 'Disclosure'

export default Disclosure
