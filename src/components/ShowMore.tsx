import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useControllable } from '../hooks/useControllable'
import './ShowMore.css'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

export interface ShowMoreProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children'> {
  /** How many lines show while collapsed. Default: 3. */
  lines?: number
  /** Controlled expanded state; pair with `onExpandedChange`. */
  expanded?: boolean
  /** Initial expanded state when uncontrolled. Default: false. */
  defaultExpanded?: boolean
  /** Called with the new state when the button is pressed. */
  onExpandedChange?: (expanded: boolean) => void
  children?: React.ReactNode
}

/**
 * Text cut to `lines` lines, with a Show more / Show less button. The button is there only when the
 * content is actually cut off (measured with a ResizeObserver, so it follows the width and the
 * content); content that fits is drawn plain. The button carries `aria-expanded` and `aria-controls`.
 */
export const ShowMore = React.forwardRef<HTMLDivElement, ShowMoreProps>(
  ({ lines = 3, expanded: expandedProp, defaultExpanded = false, onExpandedChange, className = '', style, children, ...props }, ref) => {
    const [expanded, setExpanded] = useControllable(expandedProp, defaultExpanded, onExpandedChange)
    const [clipped, setClipped] = useState(false)
    const bodyRef = useRef<HTMLDivElement>(null)
    const bodyId = useId()
    const clamp = Math.max(1, Math.floor(lines))

    // Clipped means the content is taller than the clamped box. It can be told only while clamped, so
    // an expanded section keeps the last answer (and its Show less button).
    const measure = useCallback(() => {
      const el = bodyRef.current
      if (!el || el.dataset.expanded === 'true') return
      setClipped(el.scrollHeight > el.clientHeight + 1)
    }, [])

    // Every render (the content may have changed), then whenever the box resizes.
    useIsomorphicLayoutEffect(measure)
    useEffect(() => {
      const el = bodyRef.current
      if (!el || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(measure)
      observer.observe(el)
      return () => observer.disconnect()
    }, [measure])

    const showButton = clipped || expanded

    return (
      <div
        ref={ref}
        className={['show-more', className].filter(Boolean).join(' ')}
        style={{ '--show-more-lines': clamp, ...style } as React.CSSProperties}
        {...props}
      >
        <div
          ref={bodyRef}
          id={bodyId}
          className={expanded ? 'show-more__body' : 'show-more__body show-more__body--clamped'}
          data-expanded={expanded ? 'true' : 'false'}
        >
          {children}
        </div>
        {showButton && (
          <button type="button" className="show-more__toggle" aria-expanded={expanded} aria-controls={bodyId} onClick={() => setExpanded(!expanded)}>
            {expanded ? 'Show less' : 'Show more'}
          </button>
        )}
      </div>
    )
  },
)

ShowMore.displayName = 'ShowMore'

export default ShowMore
