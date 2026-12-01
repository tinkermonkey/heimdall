// Pure math behind usePanZoom's two-finger pinch, kept apart from the hook so it can be unit
// tested without a DOM.

export interface Point {
  x: number
  y: number
}

/** The state captured when a pinch starts (or restarts after a finger is added or lifted). */
export interface PinchStart {
  /** Midpoint of the two fingers, in container-local px. */
  centre: Point
  /** Distance between the two fingers, px. */
  distance: number
  zoom: number
  pan: Point
}

export function midpoint(a: Point, b: Point): Point {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y)
}

/**
 * The zoom and pan for the fingers now at `centre`, `dist` apart. The scale follows the finger
 * spread (clamped to minZoom..maxZoom), and the world point that was under the starting centre
 * stays under the current centre, so the pinch zooms about its centre and drags the view along
 * if the centre moves. Screen = world * zoom + pan, as in usePanZoom. Two fingers on the same
 * spot (a zero start distance) give no scale change.
 */
export function pinchViewport(
  start: PinchStart,
  centre: Point,
  dist: number,
  minZoom: number,
  maxZoom: number
): { zoom: number; pan: Point } {
  const scale = start.distance > 0 ? dist / start.distance : 1
  const zoom = Math.min(maxZoom, Math.max(minZoom, start.zoom * scale))
  const ratio = zoom / start.zoom
  return {
    zoom,
    pan: {
      x: centre.x - ratio * (start.centre.x - start.pan.x),
      y: centre.y - ratio * (start.centre.y - start.pan.y),
    },
  }
}
