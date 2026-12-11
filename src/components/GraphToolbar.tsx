import React, { useCallback, useContext } from 'react'
import { GraphCanvasContext, GraphToolbarActionsContext } from './GraphCanvasContext'
import { Icon } from './Icon'
import './GraphToolbar.css'

/** Any of the 4 corners or the 4 edge-centers of the canvas. */
export type GraphToolbarPosition =
  | 'top-left' | 'top-center' | 'top-right'
  | 'right-center'
  | 'bottom-right' | 'bottom-center' | 'bottom-left'
  | 'left-center'

export interface GraphToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Default 'bottom-right'. left-center/right-center stack the buttons vertically instead of
   *  in a row, matching the edge they sit against. */
  position?: GraphToolbarPosition
  /** The actions to drive, for a toolbar rendered outside a GraphCanvas (a custom diagram built
   *  on usePanZoom). Inside a GraphCanvas it is optional and wins over the canvas's own controls
   *  when given. Without a canvas the live-simulation toggle is left out. */
  controls?: GraphToolbarControls
}

/** What GraphToolbar needs to drive a view that is not a GraphCanvas. */
export interface GraphToolbarControls {
  /** Multiplies the zoom by `factor`; the zoom buttons call it with 1.3 and 1/1.3. */
  zoomBy: (factor: number) => void
  zoomToFit: () => void
  locked: boolean
  setLocked: (locked: boolean) => void
  isFullscreen: boolean
  toggleFullscreen: () => void
  /** Disables the zoom in, zoom out and fit buttons, for a view locked at a fixed zoom (the branch map with `autoHeight`). Default false. */
  zoomDisabled?: boolean
}

// Multiplicative step for the zoom in/out buttons — matches the discrete-step feel users expect
// from explicit buttons (as opposed to wheel-zoom's continuous, gesture-scaled response).
const ZOOM_BUTTON_FACTOR = 1.3

/**
 * Floating zoom in / zoom out / zoom to fit / lock / fullscreen controls, plus a
 * live-simulation toggle shown only for a GraphCanvas with layout="galaxy". GraphCanvas renders
 * one itself by default (see its showToolbar/toolbarPosition props), so most consumers never need
 * to use this directly. Render it inside a GraphCanvas for a custom placement, or anywhere else
 * with the `controls` prop to give a custom diagram (usePanZoom) the same toolbar.
 */
export const GraphToolbar = React.forwardRef<HTMLDivElement, GraphToolbarProps>(
  ({ position = 'bottom-right', className = '', controls, ...props }, ref) => {
    const canvas = useContext(GraphCanvasContext)
    const source = controls ?? canvas
    if (!source) {
      throw new Error('GraphToolbar needs a GraphCanvas around it or a `controls` prop')
    }
    const {
      zoomBy: contextZoomBy, zoomToFit: contextZoomToFit, locked, setLocked, isFullscreen, toggleFullscreen, zoomDisabled,
    } = source
    const layout = canvas?.layout
    const liveSimulation = canvas?.liveSimulation ?? false
    const setLiveSimulation = canvas?.setLiveSimulation
    // GraphCanvas's toolbar-tagged versions of the zoom actions, so a toolbar click reports as a
    // user move / toolbar fit rather than an app's imperative call (see GraphToolbarActions).
    const toolbarActions = useContext(GraphToolbarActionsContext)
    const zoomBy = (!controls && toolbarActions?.zoomBy) || contextZoomBy
    const zoomToFit = (!controls && toolbarActions?.zoomToFit) || contextZoomToFit

    const zoomIn = useCallback(() => zoomBy(ZOOM_BUTTON_FACTOR), [zoomBy])
    const zoomOut = useCallback(() => zoomBy(1 / ZOOM_BUTTON_FACTOR), [zoomBy])
    const fitToView = useCallback(() => zoomToFit(), [zoomToFit])
    const toggleLocked = useCallback(() => setLocked(!locked), [setLocked, locked])
    const toggleLiveSimulation = useCallback(() => setLiveSimulation?.(v => !v), [setLiveSimulation])

    const classNames = [
      'graph-toolbar',
      `graph-toolbar--${position}`,
      className,
    ].filter(Boolean).join(' ')

    return (
      <div
        ref={ref}
        className={classNames}
        // Keeps GraphCanvas's own pointerdown handler from treating a click here as the start of
        // a canvas pan — same escape hatch the default GraphNode content relies on.
        data-no-drag
        {...props}
      >
        <button type="button" className="graph-toolbar__btn" onClick={zoomIn} disabled={zoomDisabled} aria-label="Zoom in">
          <Icon name="zoomIn" size={16} />
        </button>
        <button type="button" className="graph-toolbar__btn" onClick={zoomOut} disabled={zoomDisabled} aria-label="Zoom out">
          <Icon name="zoomOut" size={16} />
        </button>
        <button type="button" className="graph-toolbar__btn" onClick={fitToView} disabled={zoomDisabled} aria-label="Zoom to fit">
          <Icon name="maximize" size={16} />
        </button>
        <div className="graph-toolbar__divider" />
        <button
          type="button"
          className="graph-toolbar__btn"
          onClick={toggleLocked}
          aria-pressed={locked}
          aria-label={locked ? 'Unlock pan and zoom' : 'Lock pan and zoom'}
        >
          <Icon name={locked ? 'lock' : 'unlock'} size={16} />
        </button>
        <div className="graph-toolbar__divider" />
        <button
          type="button"
          className="graph-toolbar__btn"
          onClick={toggleFullscreen}
          aria-pressed={isFullscreen}
          aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        >
          <Icon name={isFullscreen ? 'fullscreenExit' : 'fullscreen'} size={16} />
        </button>
        {canvas && layout === 'galaxy' && (
          <>
            <div className="graph-toolbar__divider" />
            <button
              type="button"
              className="graph-toolbar__btn"
              onClick={toggleLiveSimulation}
              aria-pressed={liveSimulation}
              aria-label={liveSimulation ? 'Disable live simulation' : 'Enable live simulation'}
            >
              <Icon name="orbit" size={16} />
            </button>
          </>
        )}
      </div>
    )
  }
)

GraphToolbar.displayName = 'GraphToolbar'

export default GraphToolbar
