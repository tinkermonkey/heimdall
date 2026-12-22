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
   * focus/blur tracking on `children`, for a tooltip whose hover state lives somewhere other than
   * the element this Tooltip wraps. Visibility tracks this prop directly. With no `onOpenChange`, `children`'s pointer/focus events and Escape
   * do not show or hide it (the caller owns the state) and `delay` has no effect. With
   * `onOpenChange`, hovering and focusing the trigger ask for it to open (after `delay`), and
   * pointer leave (unless keyboard focus arrived on the trigger and is still there), blur and Escape ask for it to close:
   * the caller decides by updating `open`.
   * Omit for the default hover/focus-driven behavior.
   */
  open?: boolean
  /** Whether an uncontrolled tooltip starts shown. Ignored when `open` is set. Default `false`. */
  defaultOpen?: boolean
  /**
   * Called with the next visibility on every show and every dismissal: the delayed hover or focus
   * show, pointer leave (not while keyboard focus that arrived on the trigger is still there), blur, Escape, and `disabled`
   * turning on while shown. It fires for a controlled tooltip too, as a request: the tooltip then
   * follows `open`. A controlled tooltip (`open`) is on the Escape stack only while it is shown and
   * has this callback; without it Escape passes through to the overlay underneath, as before.
   */
  onOpenChange?: (open: boolean) => void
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
 * Meets WCAG 1.4.13: the pointer can move onto the card, and Escape hides it without moving focus.
 * It hides 100ms after the pointer leaves the trigger and the card, as soon as focus leaves both,
 * and on Escape; while keyboard focus that arrived on the trigger is still there, pointer leave leaves it
 * shown (WCAG 1.4.13 persistent: blur, Escape, `disabled`, or the app setting `open` to false end it). The card can be pressed and selected
 * while the trigger holds focus.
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
    defaultOpen = false,
    onOpenChange,
    id,
    portal = true,
    style,
    onPointerDown: onCardPointerDown,
    ...cardProps
  },
  ref,
) {
  const isControlled = open !== undefined
  const [uncontrolledVisible, setUncontrolledVisible] = useState(defaultOpen)
  const visible = isControlled ? open : uncontrolledVisible
  // Hover, focus and Escape can change an uncontrolled tooltip, or ask a controlled one that has onOpenChange.
  const canRequest = !isControlled || typeof onOpenChange === 'function'
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const onOpenChangeRef = useRef(onOpenChange)
  onOpenChangeRef.current = onOpenChange
  // The latest setOpen, so a timer started in an earlier render does not act on stale props.
  const setOpenRef = useRef<(next: boolean) => void>(() => {})
  const pressingCard = useRef(false)
  const releaseCardPress = useRef<(() => void) | null>(null)
  const [resolvedPlacement, setResolvedPlacement] = useState<TooltipPlacement>(placement)
  const showTimer = useRef<ReturnType<typeof setTimeout>>()
  const hideTimer = useRef<ReturnType<typeof setTimeout>>()
  // Set when keyboard focus arrived on the trigger; cleared when the card is dismissed (blur, Escape,
  // disabled). Only then does pointer leave leave the card shown, so a card the user dismissed with Escape
  // is not kept by a later hover.
  const focusHold = useRef(false)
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
      releaseCardPress.current?.()
    },
    [],
  )

  useEffect(() => {
    if (disabled) {
      clearTimeout(showTimer.current)
      clearTimeout(hideTimer.current)
      focusHold.current = false
      if (canRequest) setOpenRef.current(false)
    }
  }, [disabled, canRequest])

  const showTooltip = visible && !disabled && content != null

  // With no card there is nothing to protect: a press whose pointerup never came (a context menu
  // took it) must not leave the next blur ignored.
  useEffect(() => {
    if (!showTooltip) releaseCardPress.current?.()
  }, [showTooltip])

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

  // Every show and dismissal goes through here: an uncontrolled tooltip changes its own state, a
  // controlled one only asks. A request for the state it is already in is dropped.
  const setOpen = (next: boolean) => {
    if (visibleRef.current === next) return
    if (!isControlled) {
      visibleRef.current = next
      setUncontrolledVisible(next)
    }
    onOpenChangeRef.current?.(next)
  }
  setOpenRef.current = setOpen

  const show = () => {
    if (disabled || !canRequest) return
    clearTimeout(hideTimer.current)
    clearTimeout(showTimer.current)
    if (visibleRef.current) return
    showTimer.current = setTimeout(() => {
      setResolvedPlacement(placement)
      setOpenRef.current(true)
    }, delay)
  }

  // Whether keyboard focus is on the trigger, or on something in the card. `:focus-visible` leaves out
  // the focus a mouse click gives a button, so a click followed by the pointer moving away still hides
  // the card; where the browser has no `:focus-visible`, any focus counts.
  const holdsKeyboardFocus = () => {
    const active = document.activeElement
    if (!active || !(wrapperRef.current?.contains(active) || tooltipRef.current?.contains(active))) return false
    try {
      return active.matches(':focus-visible')
    } catch {
      return true
    }
  }

  // Pointer leaving the trigger or the card hides after a short delay, so the pointer can cross
  // the gap onto the card (WCAG 1.4.13 hoverable); entering either cancels it. While keyboard focus
  // that arrived on the trigger is still there, the card is persistent: pointer leave leaves it
  // (and a focus show still pending) alone, and blur, Escape or the app setting `open` to false end it.
  const scheduleHide = () => {
    if (!canRequest) return
    clearTimeout(hideTimer.current)
    if (focusHold.current && holdsKeyboardFocus()) return
    clearTimeout(showTimer.current)
    hideTimer.current = setTimeout(() => setOpenRef.current(false), HIDE_DELAY_MS)
  }

  const hide = () => {
    focusHold.current = false
    if (!canRequest) return
    clearTimeout(showTimer.current)
    clearTimeout(hideTimer.current)
    setOpen(false)
  }

  const keepOpen = () => clearTimeout(hideTimer.current)

  const handleFocus = () => {
    focusHold.current = holdsKeyboardFocus()
    show()
  }

  // A press on the card (its text, or a link in it) moves focus off the trigger, to the link or to
  // the body, before the press ends. Until it does, that blur is not the user leaving.
  const handleCardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    onCardPointerDown?.(e)
    releaseCardPress.current?.()
    pressingCard.current = true
    const release = () => {
      pressingCard.current = false
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', release, true)
      window.removeEventListener('contextmenu', release, true)
      releaseCardPress.current = null
    }
    releaseCardPress.current = release
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', release, true)
    window.addEventListener('contextmenu', release, true)
  }

  // Focus leaving for somewhere inside the wrapper or the card is not leaving. A blur inside the
  // card reaches this handler too: React bubbles it through the portal to the wrapper.
  const handleBlur = (e: React.FocusEvent) => {
    const next = e.relatedTarget
    if (pressingCard.current) return
    if (next instanceof Node && (wrapperRef.current?.contains(next) || tooltipRef.current?.contains(next))) return
    hide()
  }

  // Escape hides the card and leaves focus where it was. It joins the shared overlay stack, so
  // inside a Modal the first Escape closes the tooltip and the second the Modal. A controlled
  // tooltip with no onOpenChange has nothing to close it with, so it stays off the stack and an
  // Escape reaches the overlay under it.
  useOverlayEscape(showTooltip && canRequest, hide)

  const describedBy = (() => {
    const own = (children.props as { 'aria-describedby'?: string })['aria-describedby']
    if (!own) return tooltipId
    return own.split(/\s+/).includes(tooltipId) ? own : `${own} ${tooltipId}`
  })()

  // The id aria-describedby names has to be in the document: a portalled card is drawn only on the client.
  const cardDrawn = showTooltip && (!portal || !!host)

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
      onPointerDown={handleCardPointerDown}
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
      onFocus={handleFocus}
      onBlur={handleBlur}
    >
      {React.cloneElement(children, cardDrawn ? { 'aria-describedby': describedBy } : {})}
      {portal ? host && card && createPortal(card, host) : card}
    </span>
  )
})

Tooltip.displayName = 'Tooltip'

export default Tooltip
