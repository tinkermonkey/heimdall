import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { usePanZoom } from './usePanZoom'
import { useControllable } from './useControllable'
import { BRANCH_MAP_TOOLBAR_BAND, fitBranchMapView, fitBranchMapWidth, type BranchMapFrame } from '../utils/branchMap/fit'
import type { GraphToolbarControls, GraphToolbarPosition } from '../components/GraphToolbar'

// A wide map has to fit a phone, so the zoom floor is lower than usePanZoom's default.
export const BRANCH_MAP_MIN_ZOOM = 0.05
export const BRANCH_MAP_MAX_ZOOM = 4

/** The press began on something that opts out of pan and deselect, such as the toolbar. */
export const inNoDrag = (e: React.SyntheticEvent) => e.target instanceof Element && e.target.closest('[data-no-drag]') != null

/** `autoHeight` reserves the toolbar's band below the content, so the toolbar sits at the bottom edge on the same side. */
export const bandPosition = (p: GraphToolbarPosition): GraphToolbarPosition =>
  p === 'top-left' || p === 'left-center' ? 'bottom-left' : p === 'top-right' || p === 'right-center' ? 'bottom-right' : p === 'top-center' ? 'bottom-center' : p

/**
 * Label widths from a 2D canvas in the map's own fonts, re-made once web fonts finish loading so
 * a measure taken with a fallback font is replaced. Undefined without a DOM or a canvas context:
 * the layout then estimates. `fontsFor` names the font per label role and must be a stable
 * function (a module constant): the measure is re-made when it changes.
 */
export function useCanvasMeasure<Role extends string>(
  enabled: boolean,
  fontsFor: (sans: string, mono: string) => Record<Role, string>,
): ((text: string, role: Role) => number) | undefined {
  const [fontsReady, setFontsReady] = useState(0)
  useEffect(() => {
    if (!enabled || typeof document === 'undefined' || !document.fonts) return
    let live = true
    const bump = () => live && setFontsReady((n) => n + 1)
    document.fonts.ready.then(bump, () => {})
    document.fonts.addEventListener?.('loadingdone', bump)
    return () => {
      live = false
      document.fonts.removeEventListener?.('loadingdone', bump)
    }
  }, [enabled])
  return useMemo(() => {
    if (!enabled || typeof document === 'undefined' || typeof navigator === 'undefined' || /jsdom/i.test(navigator.userAgent)) return undefined
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) return undefined
    const cs = getComputedStyle(document.documentElement)
    const sans = cs.getPropertyValue('--font-sans').trim() || 'sans-serif'
    const mono = cs.getPropertyValue('--font-mono').trim() || 'monospace'
    const fonts = fontsFor(sans, mono)
    return (text: string, role: Role) => {
      ctx.font = fonts[role]
      return ctx.measureText(text).width
    }
    // fontsReady re-creates the measure (and so re-runs the layout) once fonts load.
  }, [enabled, fontsReady, fontsFor])
}

export interface BranchMapViewportOptions {
  containerRef: React.RefObject<HTMLDivElement | null>
  /** The computed frame: everything the map draws. */
  frame: BranchMapFrame
  /** Changes when the set of groups drawn changes; `initialView: 'fit'` fits again then. */
  groupsKey: string
  /** The canvas measure, so `initialView: 'fit'` fits again once label fonts load. */
  canvasMeasure: unknown
  initialView: 'top' | 'start' | 'fit'
  autoHeight: boolean
  showToolbar: boolean
  fullscreenContainerRef?: React.RefObject<HTMLElement | null>
  locked?: boolean
  defaultLocked?: boolean
  onLockedChange?: (locked: boolean) => void
}

/**
 * Pan, zoom, fit, fullscreen and the toolbar's controls, shared by both layouts of `BranchMap`.
 * See `BranchMapProps.autoHeight` and `initialView` for what they do.
 */
export function useBranchMapViewport({
  containerRef,
  frame,
  groupsKey,
  canvasMeasure,
  initialView,
  autoHeight,
  showToolbar,
  fullscreenContainerRef,
  locked: lockedProp,
  defaultLocked,
  onLockedChange,
}: BranchMapViewportOptions) {
  const [locked, setLockedValue] = useControllable<boolean>(lockedProp, defaultLocked ?? autoHeight, onLockedChange)
  const { transform, viewport, bind, panTo, zoomTo, getViewport } = usePanZoom({
    containerRef: containerRef as React.RefObject<HTMLElement>,
    locked,
    minZoom: BRANCH_MAP_MIN_ZOOM,
    maxZoom: BRANCH_MAP_MAX_ZOOM,
  })

  const [isFullscreen, setIsFullscreen] = useState(false)
  // `autoHeight` and locked: the map is a page element, fitted to its width. Fullscreen has a size of
  // its own, so it fits the screen instead.
  const autoFit = autoHeight && locked && !isFullscreen
  const [autoHeightPx, setAutoHeightPx] = useState<number | null>(null)

  // `autoHeight`: zoom to the container's width, top aligned, and take the height that shows all of it.
  // Reads the width only, so the height it sets does not trigger it again.
  const fitWidth = useCallback(() => {
    const el = containerRef.current
    const f = el && fitBranchMapWidth(frame, el.clientWidth, { minZoom: BRANCH_MAP_MIN_ZOOM, maxZoom: BRANCH_MAP_MAX_ZOOM }, showToolbar ? BRANCH_MAP_TOOLBAR_BAND : 0)
    if (!f) return false
    zoomTo(f.view.zoom)
    panTo(f.view.x, f.view.y)
    setAutoHeightPx(f.height)
    return true
  }, [containerRef, frame, zoomTo, panTo, showToolbar])

  // Fits the whole frame (the computed one, link arches and headers included) in the view.
  // Imperative, so it works while locked. False before the container is measured.
  const fit = useCallback(() => {
    const el = containerRef.current
    if (autoFit) return fitWidth()
    const v = el && fitBranchMapView(frame, el.clientWidth, el.clientHeight, { minZoom: BRANCH_MAP_MIN_ZOOM, maxZoom: BRANCH_MAP_MAX_ZOOM })
    if (!v) return false
    zoomTo(v.zoom)
    panTo(v.x, v.y)
    return true
  }, [containerRef, frame, zoomTo, panTo, autoFit, fitWidth])

  // `initialView: 'fit'`: fit once there is a frame and a measured container, again when the set
  // of groups changes, and again when the canvas label measure is re-made (web fonts loading moves the
  // frame before anyone has touched the map; a `measureText` prop is not tracked, since an
  // inline one is a new function every render). Not on expand or collapse, which move the frame
  // on purpose. The ResizeObserver covers a container that is not measured at mount, and the
  // fit that follows entering fullscreen once the container has its new size.
  const fitted = useRef<{ groupsKey: string; measure: unknown } | null>(null)
  const fitPending = useRef(false)
  const settle = () => {
    if (initialView !== 'fit' || autoHeight) return
    const f = fitted.current
    if (f && f.groupsKey === groupsKey && f.measure === canvasMeasure) return
    if (fit()) fitted.current = { groupsKey, measure: canvasMeasure }
  }
  const settleRef = useRef(settle)
  settleRef.current = settle
  useEffect(settle)
  const fitRef = useRef(fit)
  fitRef.current = fit
  // `autoHeight` while locked: fit again whenever the frame changes (groups, expand and collapse,
  // fonts), on locking and on leaving fullscreen. Before paint, so the page never shows the old height.
  useLayoutEffect(() => {
    if (autoFit) fitWidth()
  }, [autoFit, fitWidth])
  const autoFitRef = useRef(autoFit)
  autoFitRef.current = autoFit
  const fitWidthRef = useRef(fitWidth)
  fitWidthRef.current = fitWidth
  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    let width = el.clientWidth
    const ro = new ResizeObserver(() => {
      if (fitPending.current && fitRef.current()) fitPending.current = false
      settleRef.current()
      // Width only: the height `autoHeight` sets changes the box too.
      if (el.clientWidth !== width) {
        width = el.clientWidth
        if (autoFitRef.current) fitWidthRef.current()
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [containerRef])

  // ---- Toolbar: the same GraphToolbar as GraphCanvas, driven through its `controls` prop --------

  useEffect(() => {
    const sync = () => {
      const on = document.fullscreenElement != null && document.fullscreenElement === (fullscreenContainerRef?.current ?? containerRef.current)
      setIsFullscreen(on)
      // The container is resized by the transition: fit once it has its new size.
      fitPending.current = on
    }
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [containerRef, fullscreenContainerRef])
  const toggleFullscreen = useCallback(() => {
    const target = fullscreenContainerRef?.current ?? containerRef.current
    if (document.fullscreenElement === target) document.exitFullscreen?.()?.catch((err: unknown) => console.warn('BranchMap: exitFullscreen() was rejected', err))
    else target?.requestFullscreen?.()?.catch((err: unknown) => console.warn('BranchMap: requestFullscreen() was rejected', err))
  }, [containerRef, fullscreenContainerRef])
  const zoomBy = useCallback(
    (factor: number) => {
      const el = containerRef.current
      // About the middle of the view, so the content stays put.
      zoomTo(getViewport().zoom * factor, el ? el.clientWidth / 2 : undefined, el ? el.clientHeight / 2 : undefined)
    },
    [containerRef, zoomTo, getViewport],
  )
  const toolbarControls = useMemo<GraphToolbarControls>(
    () => ({
      zoomBy,
      zoomToFit: () => void fit(),
      locked,
      zoomDisabled: autoFit,
      setLocked: setLockedValue,
      isFullscreen,
      toggleFullscreen,
    }),
    [zoomBy, fit, locked, autoFit, setLockedValue, isFullscreen, toggleFullscreen],
  )

  return { locked, transform, viewport, bind, panTo, zoomTo, getViewport, isFullscreen, autoFit, autoHeightPx, fit, toolbarControls }
}
