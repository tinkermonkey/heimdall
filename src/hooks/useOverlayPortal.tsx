import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { registerPortalOwner } from './useDropdownPortal'

// useLayoutEffect warns during server rendering; the effect only matters in the browser.
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/** Attribute set on the root (the backdrop) of every portalled Modal, Drawer and CommandPalette. */
export const OVERLAY_PORTAL_ATTR = 'data-overlay-portal'

/**
 * Put this on an element that sits above the page in its own stacking context (GraphCanvas's
 * maximized view does): overlays opened from inside it render in it instead of `document.body`,
 * where they'd end up underneath.
 */
export const OVERLAY_ROOT_ATTR = 'data-overlay-root'

// Open overlays stack in the order they opened: each takes the next z-index above its base, and the
// count starts again when none is open.
let openOverlays = 0
let topLayer = 0

function acquireLayer(): number {
  if (openOverlays === 0) topLayer = 0
  openOverlays++
  return ++topLayer
}

function releaseLayer() {
  openOverlays--
}

/**
 * Where an overlay opened from `anchor` renders: the fullscreen element when it holds the anchor
 * (nothing outside it is visible in native fullscreen), else the nearest `[data-overlay-root]`
 * ancestor, else `document.body`.
 */
function resolveHost(anchor: Element | null): Element {
  const fullscreen = document.fullscreenElement
  if (fullscreen && anchor && fullscreen.contains(anchor)) return fullscreen
  return anchor?.closest(`[${OVERLAY_ROOT_ATTR}]`) ?? document.body
}

export interface UseOverlayPortalOptions {
  /** The overlay's element exists (a Drawer with `keepMounted` exists while closed). */
  mounted: boolean
  /** The overlay is shown, so it takes the next layer in the stack. */
  open: boolean
  /** The z-index of the first open overlay: Modal and Drawer 200, CommandPalette 1000. Each overlay opened after it sits one above. */
  baseZIndex: number
}

export interface UseOverlayPortalReturn {
  /** True once the overlay is in its portal. Start the focus trap then, not before. */
  ready: boolean
  /** Spread onto the overlay's root element. */
  overlayProps: { [OVERLAY_PORTAL_ATTR]: string }
  /** The root's z-index (inline, over the stylesheet's) once the overlay is open; undefined while it is closed. */
  zIndex: number | undefined
  /** Wraps the overlay element: it goes in the portal, and a hidden marker stays where the component sits. */
  renderOverlay: (overlay: ReactNode) => ReactNode
}

/**
 * Renders Modal, Drawer and CommandPalette in a portal on `document.body`, the way
 * `useDropdownPortal` does for dropdown panels. A sticky or stacked ancestor (the shell's titlebar,
 * topbar or sidebar) can't trap an overlay that isn't its descendant: a Modal opened from a chrome
 * slot sits above the rest of the shell.
 *
 * Nothing touches `document` during render. Server rendering and the first client render draw an
 * open overlay in place, so the server's HTML has it and hydration matches; a layout effect then
 * moves it into the portal before paint. An overlay that opens later goes straight to the portal,
 * drawn once, in the same frame it opens.
 *
 * Overlays opened inside a fullscreen element or a `[data-overlay-root]` render in it, because
 * `document.body` is hidden or covered there.
 *
 * `containsAcrossPortals` counts the overlay as inside whatever rendered it, so a Popover's
 * outside-click handler ignores clicks in a dialog the Popover opened.
 */
export function useOverlayPortal({ mounted, open, baseZIndex }: UseOverlayPortalOptions): UseOverlayPortalReturn {
  const id = useId()
  const anchorRef = useRef<HTMLSpanElement>(null)
  const [host, setHost] = useState<Element | null>(null)
  const [layer, setLayer] = useState(0)

  // False for the server render and the first client render, which draw the overlay in place (the
  // same markup, so hydration matches); a layout effect sets it before the browser paints.
  const [placed, setPlaced] = useState(false)
  useIsomorphicLayoutEffect(() => setPlaced(true), [])

  useIsomorphicLayoutEffect(() => {
    if (!mounted || !placed) {
      setHost(null)
      return
    }
    const resolve = () => setHost(resolveHost(anchorRef.current))
    resolve()
    document.addEventListener('fullscreenchange', resolve)
    return () => document.removeEventListener('fullscreenchange', resolve)
  }, [mounted, placed])

  useIsomorphicLayoutEffect(() => {
    if (!open) {
      setLayer(0)
      return
    }
    setLayer(acquireLayer())
    return releaseLayer
  }, [open])

  useIsomorphicLayoutEffect(() => {
    const anchor = anchorRef.current
    const root = host?.querySelector(`[${OVERLAY_PORTAL_ATTR}="${id}"]`)
    if (!anchor || !root) return
    return registerPortalOwner(root, anchor)
  }, [host, id])

  return {
    ready: mounted && placed && host !== null,
    overlayProps: { [OVERLAY_PORTAL_ATTR]: id },
    zIndex: layer > 0 ? baseZIndex + layer : undefined,
    renderOverlay: (overlay) => {
      if (!mounted) return null
      if (!placed) return overlay
      return (
        <>
          <span ref={anchorRef} hidden data-overlay-anchor="" />
          {host ? createPortal(overlay, host) : null}
        </>
      )
    },
  }
}
