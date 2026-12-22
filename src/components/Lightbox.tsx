import React, { useEffect, useRef } from 'react'
import { Icon } from './Icon'
import { useFocusTrap } from '../hooks/useFocusTrap'
import { useBodyOverflow } from '../hooks/useBodyOverflow'
import { useOverlayEscape } from '../hooks/useOverlayEscape'
import { useOverlayPortal } from '../hooks/useOverlayPortal'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { keyBelongsToControl, lightboxMove, swipeStep } from '../utils/lightboxNavigation'
import './Lightbox.css'

/** One image in the Lightbox's filmstrip. */
export interface LightboxThumb {
  key: string
  src: string
  /** The thumbnail button's accessible name. */
  alt: string
}

/** A placeholder cell in the filmstrip, for an image that is on its way. */
export interface LightboxPending {
  /** Drawn before `thumbs[at]`; at the end when `at` equals the number of thumbs. */
  at: number
  label: string
}

export interface LightboxProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'children' | 'title'> {
  /** Whether the viewer is shown. */
  open: boolean
  /** Called for Escape (the topmost overlay only), the close button and a click on the scrim. */
  onClose: () => void
  /** The dialog's accessible name. */
  label: string
  /** The shown image's position in the set, and how many there are. */
  index: number
  count: number
  /** Called with the position a key, a swipe, a button or a thumbnail asks for. Never called for a position outside the set. */
  onIndexChange: (index: number) => void
  /** The image, and its loading or broken state, drawn as large as fits. The app renders it. */
  stage: React.ReactNode
  /** The column beside the stage (below it on a phone): what the image is, and what can be done with it. */
  details?: React.ReactNode
  /** The counter over the stage, in a polite live region. Defaults to `"3 / 12"`. */
  counter?: React.ReactNode
  /** The set as 48px thumbnails along the stage's foot, the current one ringed. Not drawn on a phone or when there is one. */
  thumbs?: LightboxThumb[]
  /** A dashed cell in the filmstrip, e.g. for an image being made. */
  pending?: LightboxPending | null
  /** Single keys (lower case) the viewer's owner handles; ignored while a field or menu has the key, and with Ctrl, Meta or Alt held. */
  shortcuts?: Record<string, () => void>
}

const PHONE_QUERY = '(max-width: 768px)'

/**
 * A full-window image viewer: a scrim, a stage with previous and next, a counter, an optional
 * filmstrip, and a details column. It is a frame; the app renders the image into `stage`.
 *
 * ArrowLeft, ArrowRight, Home and End move (they stop at the ends and are left alone inside fields,
 * menus and listboxes), a horizontal touch swipe of 48px or more moves, and Escape closes the topmost
 * overlay only, so an open `RowMenu` or `Tooltip` inside the viewer closes first. Focus is trapped
 * in the dialog, returns to where it was on close, and comes back into the dialog when a move
 * removes the control that had it.
 */
export const Lightbox = React.forwardRef<HTMLDivElement, LightboxProps>(
  (
    { open, onClose, label, index, count, onIndexChange, stage, details, counter, thumbs, pending, shortcuts, className = '', onKeyDown, ...props },
    ref
  ) => {
    const dialogRef = useRef<HTMLDivElement>(null)
    const backdropRef = useRef<HTMLDivElement>(null)
    const stripRef = useRef<HTMLDivElement>(null)
    const touch = useRef<{ id: number; x: number; y: number } | null>(null)
    const touchPointers = useRef(new Set<number>())
    const isPhone = useMediaQuery(PHONE_QUERY)

    React.useImperativeHandle(ref, () => dialogRef.current as HTMLDivElement)

    const portal = useOverlayPortal({ mounted: open, open, baseZIndex: 200 })
    // The dialog itself takes focus on open (below), not its first button: the viewer's keys work from there
    // and no control shows a focus ring that was not asked for. The trap still holds Tab inside and returns
    // focus on close.
    useFocusTrap(dialogRef, open && portal.ready, { initialFocus: false })
    useEffect(() => {
      if (open && portal.ready) dialogRef.current?.focus()
    }, [open, portal.ready])
    useBodyOverflow(open)
    useOverlayEscape(open, onClose)

    // Keep the current thumbnail in sight as the viewer moves.
    useEffect(() => {
      if (!open || !portal.ready) return
      const current = stripRef.current?.querySelector<HTMLElement>('[aria-current="true"]')
      current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
    }, [index, open, portal.ready, isPhone])

    // Something can remove the control that had focus (the details of one image give way to another's, a
    // button in the details removes itself, a dialog on top hands focus back to a menu item that is gone),
    // and the keys and the focus trap only work from inside. Checked a frame after a render, after a change
    // anywhere inside the dialog and after focus leaves to nowhere, once anything on top has handed focus back.
    const recoverFocus = useRef<() => void>(() => {})
    useEffect(() => {
      recoverFocus.current = () => {
        const dialog = dialogRef.current
        const active = document.activeElement
        if (dialog && (!active || active === document.body || !document.contains(active))) dialog.focus()
      }
    })
    useEffect(() => {
      if (!open || !portal.ready) return
      const dialog = dialogRef.current
      if (!dialog) return
      let frame = 0
      const schedule = () => {
        cancelAnimationFrame(frame)
        frame = requestAnimationFrame(() => recoverFocus.current())
      }
      const observer = new MutationObserver(schedule)
      observer.observe(dialog, { childList: true, subtree: true })
      dialog.addEventListener('focusout', schedule)
      schedule()
      return () => {
        observer.disconnect()
        dialog.removeEventListener('focusout', schedule)
        cancelAnimationFrame(frame)
      }
    }, [open, portal.ready])
    useEffect(() => {
      if (!open || !portal.ready) return
      const frame = requestAnimationFrame(() => recoverFocus.current())
      return () => cancelAnimationFrame(frame)
    })

    const move = (next: number | null) => {
      if (next === null || next < 0 || next >= count || next === index) return false
      onIndexChange(next)
      return true
    }

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
      onKeyDown?.(e)
      // React events bubble through portals: a dialog opened from the details is not the viewer's to key.
      if (!e.currentTarget.contains(e.target as Node)) return
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || keyBelongsToControl(e.target)) return
      const shortcut = shortcuts?.[e.key.toLowerCase()]
      if (shortcut) {
        e.preventDefault()
        shortcut()
        return
      }
      const next = lightboxMove(index, e.key, count)
      if (next === null) return
      e.preventDefault()
      move(next)
      // Focus in the filmstrip follows the current thumbnail, so the next Tab leaves the strip.
      if (stripRef.current?.contains(e.target as Node)) {
        requestAnimationFrame(() => stripRef.current?.querySelector<HTMLElement>('[aria-current="true"]')?.focus())
      }
    }

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== 'touch') {
        touch.current = null
        return
      }
      // A second finger down makes it a pinch or a spread, not a swipe.
      if (e.isPrimary !== false) touchPointers.current.clear()
      touchPointers.current.add(e.pointerId)
      touch.current = touchPointers.current.size === 1 ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null
    }
    const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
      touchPointers.current.delete(e.pointerId)
      touch.current = null
    }
    const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      touchPointers.current.delete(e.pointerId)
      const start = touch.current
      touch.current = null
      if (!start || start.id !== e.pointerId) return
      const step = swipeStep(e.clientX - start.x, e.clientY - start.y)
      if (step !== 0) move(index + step)
    }

    const handleBackdropClick = (e: React.MouseEvent) => {
      if (e.target === backdropRef.current) onClose()
    }

    if (!open) return null

    const pendingCell = pending && pending.at >= 0 && pending.at <= (thumbs?.length ?? 0) ? pending : null
    const showStrip = !isPhone && thumbs && thumbs.length + (pendingCell ? 1 : 0) > 1
    // One tab stop in the strip: the current thumbnail, or the first when the current image has none.
    const tabStop = thumbs?.some((_, i) => i === index) ? index : 0
    const cells: React.ReactNode[] = (thumbs ?? []).map((t, i) => (
      <button
        key={t.key}
        type="button"
        className="lightbox__thumb"
        aria-label={t.alt}
        aria-current={i === index ? 'true' : undefined}
        tabIndex={i === tabStop ? 0 : -1}
        onClick={() => move(i)}
      >
        <img src={t.src} alt="" loading="lazy" draggable={false} />
      </button>
    ))
    if (pendingCell) {
      cells.splice(
        pendingCell.at,
        0,
        <span key="pending" className="lightbox__thumb lightbox__thumb--pending" role="img" aria-label={pendingCell.label}>
          <Icon name="clock" size={14} />
        </span>
      )
    }

    const atStart = index <= 0
    const atEnd = index >= count - 1

    return portal.renderOverlay(
      <div
        ref={backdropRef}
        className="lightbox-backdrop"
        style={portal.zIndex === undefined ? undefined : { zIndex: portal.zIndex }}
        onClick={handleBackdropClick}
        {...portal.overlayProps}
      >
        <div
          ref={dialogRef}
          className={['lightbox', className].filter(Boolean).join(' ')}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          tabIndex={-1}
          {...props}
          onKeyDown={handleKeyDown}
        >
          <div className="lightbox__stage">
            <div className="lightbox__viewport">
              <div className="lightbox__counter" aria-live="polite" aria-atomic="true">
                {counter ?? `${count > 0 ? index + 1 : 0} / ${count}`}
              </div>
              <button type="button" className="lightbox__close" aria-label="Close" onClick={onClose}>
                <Icon name="x" size={14} />
              </button>
              <div
                className="lightbox__image"
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerCancel}
              >
                {stage}
              </div>
              <button
                type="button"
                className="lightbox__nav lightbox__nav--prev"
                aria-label="Previous image"
                aria-disabled={atStart}
                onClick={() => move(index - 1)}
              >
                <Icon name="chevronLeft" size={20} />
              </button>
              <button
                type="button"
                className="lightbox__nav lightbox__nav--next"
                aria-label="Next image"
                aria-disabled={atEnd}
                onClick={() => move(index + 1)}
              >
                <Icon name="chevronRight" size={20} />
              </button>
            </div>
            {showStrip && (
              <div ref={stripRef} className="lightbox__strip" role="group" aria-label="All images">
                {cells}
              </div>
            )}
          </div>
          {details != null && <div className="lightbox__details">{details}</div>}
        </div>
      </div>
    )
  }
)

Lightbox.displayName = 'Lightbox'

export default Lightbox
