import React, { forwardRef, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useOverlayEscape } from '../hooks/useOverlayEscape'
import { DROPDOWN_PORTAL_ATTR, registerPortalOwner } from '../hooks/useDropdownPortal'
import { resolveOverlayHost } from '../hooks/useOverlayPortal'
import { computeTooltipPosition } from './tooltipPlacement'
import './Tooltip.css'

export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right'

// useLayoutEffect warns during server rendering; the effect only matters in the browser.
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/** How long the card stays after the pointer leaves the trigger or the card, so it can cross the gap between them. */
const HIDE_DELAY_MS = 100

export interface TooltipProps
  extends Omit<React.HTMLAttributes<HTMLDivElement>, 'content' | 'children' | 'id' | 'onPointerEnter' | 'onPointerLeave'> {
  content: React.ReactNode
  children: React.ReactElement
  placement?: TooltipPlacement
  delay?: number
  offset?: number
  /** Extra class on the tooltip card. */
  className?: string
  disabled?: boolean
  /**
   * Drives visibility externally instead of the component's own pointer-enter/leave and
   * focus/blur tracking on `children` — e.g. GraphCanvas's nodeTooltip/edgeTooltip overlay, whose
   * hover state lives on the node/edge itself rather than on whatever wraps this Tooltip. When
   * set, `children`'s pointer/focus events no longer show or hide the tooltip and `delay` has no
   * effect; visibility tracks this prop directly, and Escape does not hide it (there is no change
   * callback: the caller owns the state). Omit for the default hover/focus-driven behavior.
   */
  open?: boolean
  /**
   * Optional externally-controlled id for the tooltip card element. When provided, this id is used
   * instead of the auto-generated one, allowing trigger elements elsewhere in the DOM to reference
   * it via `aria-describedby`. Omit to use the default auto-generated id.
   */
  id?: string
  /**
   * Render the card in a portal on `document.body` (`position: fixed`), so an `overflow: hidden`
   * or scrolling ancestor can't clip it. It is placed by `computeTooltipPosition`: it flips to a
   * side with room, stays inside the viewport, and follows the trigger on scroll and resize. In a
   * fullscreen element, or inside a `[data-overlay-root]` (a maximized GraphCanvas), it renders
   * there instead, as Modal does. Pass `false` to keep the card inside the wrapper, positioned
   * with CSS (clipped by an `overflow` ancestor). Default `true`.
   */
  portal?: boolean
}

/**
 * Short hover/focus hint on a single child. The `.tooltip-wrapper` span stays around `children`;
 * the forwarded `ref` is that span's. Other props (`data-testid`, `aria-*`, `style`) go on the card.
 * Meets WCAG 1.4.13: the pointer can move onto the card, Escape hides it without moving focus, and
 * it stays until the pointer or focus leaves.
 */
export const Tooltip = forwardRef<HTMLSpanElement, TooltipProps>(function Tooltip(
  {
    content,
    children,
    placement = 'top',
    delay = 200,
    offset = 6,
    className = '',
    disabled = false,
    open,
    id,
    portal = true,
    style,
    ...cardProps
  },
  ref,
) {
  const isControlled = open !== undefined
  const [uncontrolledVisible, setUncontrolledVisible] = useState(false)
  const visible = isControlled ? open : uncontrolledVisible
  const [resolvedPlacement, setResolvedPlacement] = useState<TooltipPlacement>(placement)
  const showTimer = useRef<ReturnType<typeof setTimeout>>()
  const hideTimer = useRef<ReturnType<typeof setTimeout>>()
  const wrapperRef = useRef<HTMLSpanElement | null>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const autoId = useId()
  const tooltipId = id ?? autoId

  // Nothing touches `document` during render: a portalled card is drawn once mounted on the client.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const [host, setHost] = useState<Element | null>(null)

  const setRefs = useCallback(
    (node: HTMLSpanElement | null) => {
      wrapperRef.current = node
      if (typeof ref === 'function') ref(node)
      else if (ref) ref.current = node
    },
    [ref],
  )

  useEffect(
    () => () => {
      clearTimeout(showTimer.current)
      clearTimeout(hideTimer.current)
    },
    [],
  )

  useEffect(() => {
    if (disabled) {
      clearTimeout(showTimer.current)
      clearTimeout(hideTimer.current)
      if (!isControlled) setUncontrolledVisible(false)
    }
  }, [disabled, isControlled])

  const showTooltip = visible && !disabled && content != null

  // Resets to the caller-requested placement on hide, so a flip applied while visible (below)
  // doesn't linger unflipped into the next show — uncontrolled mode gets this for free from
  // show()'s own setResolvedPlacement(placement), but controlled mode has no per-show hook to
  // reset from, since visibility just follows `open` directly.
  useEffect(() => {
    if (!visible) setResolvedPlacement(placement)
  }, [visible, placement])

  // Inline card (portal={false}): CSS places it; flip to the opposite side if it leaves the viewport.
  useIsomorphicLayoutEffect(() => {
    if (!visible || portal) return
    const tooltipEl = tooltipRef.current
    if (!tooltipEl) return

    const rect = tooltipEl.getBoundingClientRect()
    if (placement === 'top' && rect.top < 0) {
      setResolvedPlacement('bottom')
    } else if (placement === 'bottom' && rect.bottom > window.innerHeight) {
      setResolvedPlacement('top')
    } else if (placement === 'left' && rect.left < 0) {
      setResolvedPlacement('right')
    } else if (placement === 'right' && rect.right > window.innerWidth) {
      setResolvedPlacement('left')
    }
  }, [visible, placement, portal])

  const portalled = portal && mounted

  // Portalled card: where it renders (body, a fullscreen element or an overlay root) while shown.
  useIsomorphicLayoutEffect(() => {
    if (!portalled || !showTooltip) {
      setHost(null)
      return
    }
    const resolve = () => setHost(resolveOverlayHost(wrapperRef.current))
    resolve()
    document.addEventListener('fullscreenchange', resolve)
    return () => document.removeEventListener('fullscreenchange', resolve)
  }, [portalled, showTooltip])

  // Portalled card: place it from the trigger's rect, and again on scroll (any ancestor), resize
  // and a change of the card's or trigger's size.
  useIsomorphicLayoutEffect(() => {
    if (!portalled || !showTooltip || !host) return
    const update = () => {
      const anchor = wrapperRef.current
      const card = tooltipRef.current
      if (!anchor || !card) return
      const size = card.getBoundingClientRect()
      const pos = computeTooltipPosition({
        anchor: anchor.getBoundingClientRect(),
        card: { width: size.width, height: size.height },
        bounds: { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight },
        placement,
        offset,
      })
      card.style.top = `${pos.top}px`
      card.style.left = `${pos.left}px`
      card.dataset.placement = pos.placement
    }
    update()

    let frame = 0
    const schedule = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        update()
      })
    }
    // Capture phase: scroll events don't bubble, so this catches any scrolling ancestor.
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('resize', schedule)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null
    if (ro) {
      if (wrapperRef.current) ro.observe(wrapperRef.current)
      if (tooltipRef.current) ro.observe(tooltipRef.current)
    }
    return () => {
      if (frame) cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
      ro?.disconnect()
    }
  }, [portalled, showTooltip, host, placement, offset, content])

  // A click on the portalled card counts as inside whatever holds the trigger (a Popover or dropdown
  // panel), so its outside-click handler (containsAcrossPortals) doesn't close that surface.
  useIsomorphicLayoutEffect(() => {
    const card = tooltipRef.current
    const anchor = wrapperRef.current
    if (!portalled || !showTooltip || !host || !card || !anchor) return
    return registerPortalOwner(card, anchor)
  }, [portalled, showTooltip, host])

  const show = () => {
    if (disabled || isControlled) return
    clearTimeout(hideTimer.current)
    clearTimeout(showTimer.current)
    if (uncontrolledVisible) return
    showTimer.current = setTimeout(() => {
      setResolvedPlacement(placement)
      setUncontrolledVisible(true)
    }, delay)
  }

  // Pointer leaving the trigger or the card hides after a short delay, so the pointer can cross
  // the gap onto the card (WCAG 1.4.13 hoverable); entering either cancels it.
  const scheduleHide = () => {
    if (isControlled) return
    clearTimeout(showTimer.current)
    clearTimeout(hideTimer.current)
    hideTimer.current = setTimeout(() => setUncontrolledVisible(false), HIDE_DELAY_MS)
  }

  const hide = () => {
    if (isControlled) return
    clearTimeout(showTimer.current)
    clearTimeout(hideTimer.current)
    setUncontrolledVisible(false)
  }

  const keepOpen = () => clearTimeout(hideTimer.current)

  // Escape hides the card and leaves focus where it was. It joins the shared overlay stack, so
  // inside a Modal the first Escape closes the tooltip and the second the Modal.
  useOverlayEscape(showTooltip && !isControlled, hide)

  const describedBy = (() => {
    const own = (children.props as { 'aria-describedby'?: string })['aria-describedby']
    if (!own) return tooltipId
    return own.split(/\s+/).includes(tooltipId) ? own : `${own} ${tooltipId}`
  })()

  const card = showTooltip && (
    <div
      {...cardProps}
      {...(portal ? { [DROPDOWN_PORTAL_ATTR]: '' } : {})}
      ref={tooltipRef}
      role="tooltip"
      id={tooltipId}
      className={['tooltip', portal ? 'tooltip--portal' : `tooltip--${resolvedPlacement}`, className]
        .filter(Boolean)
        .join(' ')}
      style={{ ...style, '--tooltip-offset': `${offset}px` } as React.CSSProperties}
      onPointerEnter={keepOpen}
      onPointerLeave={scheduleHide}
    >
      {content}
    </div>
  )

  return (
    <span
      ref={setRefs}
      className="tooltip-wrapper"
      onPointerEnter={show}
      onPointerLeave={scheduleHide}
      onFocus={show}
      onBlur={hide}
    >
      {React.cloneElement(children, showTooltip ? { 'aria-describedby': describedBy } : {})}
      {portal ? host && card && createPortal(card, host) : card}
    </span>
  )
})

Tooltip.displayName = 'Tooltip'

export default Tooltip
