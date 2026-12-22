import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { useControllable } from '../hooks/useControllable'
import './ShowMore.css'

const CLAMPED = 'show-more__body--clamped'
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
 * content); content that fits is drawn plain, expanded or not. The button carries `aria-expanded` and `aria-controls`.
 */
export const ShowMore = React.forwardRef<HTMLDivElement, ShowMoreProps>(
  ({ lines = 3, expanded: expandedProp, defaultExpanded = false, onExpandedChange, className = '', style, children, ...props }, ref) => {
    const [expanded, setExpanded] = useControllable(expandedProp, defaultExpanded, onExpandedChange)
    const [clipped, setClipped] = useState(false)
    const bodyRef = useRef<HTMLDivElement>(null)
    const bodyId = useId()
    const clamp = Math.max(1, Math.floor(lines))

    // Clipped means the content is taller than the clamped box. While expanded the box is not clamped,
    // so clamp it for the moment of the reading (nothing is painted in between).
    const measure = useCallback(() => {
      const el = bodyRef.current
      if (!el) return
      const wasClamped = el.classList.contains(CLAMPED)
      if (!wasClamped) el.classList.add(CLAMPED)
      setClipped(el.scrollHeight > el.clientHeight + 1)
      if (!wasClamped) el.classList.remove(CLAMPED)
    }, [])

    // Every render (the content may have changed), then whenever the box or its content resizes (the
    // box alone stays the same size once the text is cut off, so the content is watched too).
    useIsomorphicLayoutEffect(measure)
    useEffect(() => {
      const el = bodyRef.current
      if (!el || typeof ResizeObserver === 'undefined') return
      const observer = new ResizeObserver(measure)
      observer.observe(el)
      if (el.firstElementChild) observer.observe(el.firstElementChild)
      return () => observer.disconnect()
    }, [measure])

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
          className={expanded ? 'show-more__body' : `show-more__body ${CLAMPED}`}
        >
          <div className="show-more__content">{children}</div>
        </div>
        {clipped && (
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
