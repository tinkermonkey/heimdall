import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'
import { useFileDrop, type UseFileDropOptions } from '../hooks/useFileDrop'
import { resolveOverlayHost } from '../hooks/useOverlayPortal'
import './DropZone.css'

// useLayoutEffect warns during server rendering; the overlay only exists in the browser.
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

export interface DropZoneProps extends UseFileDropOptions {
  /** The text on the overlay, and what a screen reader announces while a file is dragged over. Default "Drop files here". */
  label?: string
}

/**
 * A drop target for files and pasted images: while a file is dragged over the window (or over `target`) an amber
 * dashed overlay covers it with a label, and a status region announces the label to screen readers. It takes
 * `useFileDrop`'s options and renders nothing while `enabled` is false.
 *
 * The overlay lets pointer events through, so it never takes the drop itself. Always offer a file-picker button
 * beside it: dragging cannot be done from the keyboard.
 */
export function DropZone({ label = 'Drop files here', ...options }: DropZoneProps) {
  const { enabled = true, target } = options
  const { dragging } = useFileDrop(options)
  const anchorRef = useRef<HTMLSpanElement>(null)
  // The element's rectangle while it is dragged over, for the overlay to sit on.
  const [rect, setRect] = useState<DOMRect | null>(null)

  useIsomorphicLayoutEffect(() => {
    const el = target?.current
    if (!dragging || !el) {
      setRect(null)
      return
    }
    const measure = () => setRect(el.getBoundingClientRect())
    measure()
    window.addEventListener('scroll', measure, true)
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('scroll', measure, true)
      window.removeEventListener('resize', measure)
    }
  }, [dragging, target])

  if (!enabled) return null

  const style: CSSProperties | undefined = rect ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height } : undefined
  // Over an element the overlay waits for its first measurement; over the window it has nothing to wait for.
  const overlay =
    dragging && (!target || rect) ? (
      <div className={`drop-zone${target ? ' drop-zone--element' : ''}`} style={style} aria-hidden="true">
        <div className="drop-zone__box">
          <Icon name="upload" size={20} />
          <span className="drop-zone__label">{label}</span>
        </div>
      </div>
    ) : null

  return (
    <>
      <span ref={anchorRef} role="status" aria-live="polite" aria-atomic="true" className="heimdall-visually-hidden">
        {dragging ? label : ''}
      </span>
      {overlay && createPortal(overlay, resolveOverlayHost(anchorRef.current))}
    </>
  )
}
