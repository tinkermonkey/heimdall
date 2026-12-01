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
