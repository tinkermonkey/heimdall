/** A rectangle in map units: the view's computed frame (stations, labels, headers, links). */
export interface BranchMapFrame {
  x: number
  y: number
  w: number
  h: number
}

/** The pan and zoom `usePanZoom` holds: `screen = (point - frame) * zoom + pan`. */
export interface BranchMapView {
  x: number
  y: number
  zoom: number
}

export interface BranchMapFitOptions {
  /** Zoom floor. */
  minZoom: number
  /** Zoom ceiling. A fit never magnifies past 1 even when this is higher: a small map is centred, not blown up. */
  maxZoom: number
}

/**
 * The view that shows all of `frame` inside a `width` x `height` container, centred. Null while
 * either is empty (the container is not measured yet, or there is nothing to draw).
 */
export function fitBranchMapView(frame: BranchMapFrame, width: number, height: number, { minZoom, maxZoom }: BranchMapFitOptions): BranchMapView | null {
  if (!(frame.w > 0) || !(frame.h > 0) || !(width > 0) || !(height > 0)) return null
  const zoom = Math.min(Math.max(Math.min(width / frame.w, height / frame.h), minZoom), Math.min(maxZoom, 1))
  return { zoom, x: (width - frame.w * zoom) / 2, y: (height - frame.h * zoom) / 2 }
}

/**
 * The band an `autoHeight` map reserves below its content for the toolbar, in px: the toolbar's 28px
 * buttons, 4px padding and 1px border (38px), its 14px clearance from the bottom edge
 * (`.graph-toolbar--bottom-*` in GraphToolbar.css), and an 8px gap above it. Keep in step with that CSS.
 */
export const BRANCH_MAP_TOOLBAR_BAND = 60

/** The fit of an `autoHeight` map: the view, and the height the container takes to show it. */
export interface BranchMapWidthFit {
  view: BranchMapView
  /** The container's height in px: `frame.h * zoom` rounded up to a whole pixel so nothing is clipped, plus the reserved band. */
  height: number
}

/**
 * Fits `frame` to a container `width` and reports the height that shows all of it at that zoom:
 * the zoom is `min(1, width / frame.w)` (never magnified, like `fitBranchMapView`) floored at
 * `minZoom`, the view sits at the top, and a frame narrower than the container is centred across.
 * The frame already carries the map's padding. `reserve` px are added to the height below the content
 * (the toolbar's band). Null while the frame or the width is empty.
 */
export function fitBranchMapWidth(frame: BranchMapFrame, width: number, { minZoom, maxZoom }: BranchMapFitOptions, reserve = 0): BranchMapWidthFit | null {
  if (!(frame.w > 0) || !(frame.h > 0) || !(width > 0)) return null
  const zoom = Math.min(Math.max(width / frame.w, minZoom), Math.min(maxZoom, 1))
  return { view: { zoom, x: (width - frame.w * zoom) / 2, y: 0 }, height: Math.ceil(frame.h * zoom) + Math.max(0, reserve) }
}
