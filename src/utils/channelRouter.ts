import type { Point } from './graph'

export interface RoutedEdge {
  d: string
  mid: Point
  angle: number
  points: Point[]
  /** Marks this as an orthogonal polyline (not a bezier curve). Used to distinguish from
   *  BezierPathResult when sampling label positions — polylines use linear interpolation,
   *  while beziers use curve functions. */
  isPolyline: true
  /** Label anchors in order of preference: the midpoint of each straight segment, longest first
   *  (polylineToRoutedEdge). A renderer tries these before sampling the path by parameter, which
   *  lands on a bend corner for an L-shaped route. */
  labelAnchors?: Point[]
  /** Where this edge's label may sit, when that is only part of its route: a declared bus
   *  member's own branch (onBusBranch). Label placement samples this instead of `points`. */
  labelPath?: Point[]
  /** The shared arrowhead of a packed bus band under pressure (busBandHeads, #546): its tip and
   *  two base corners. An edge with one draws it in place of its own arrowhead. */
  bandHead?: Point[]
}

/**
 * Wraps a precomputed orthogonal polyline (e.g. from utils/orthogonalLayout) in the RoutedEdge
 * shape GraphCanvas renders: SVG path, label midpoint and end angle. Returns null for a route with
 * nothing to draw: fewer than two points, or no length (every point the same, #570), so GraphCanvas
 * makes no path for it.
 */
export function polylineToRoutedEdge(points: readonly Point[]): RoutedEdge | null {
  if (points.length < 2 || points.every(p => p.x === points[0].x && p.y === points[0].y)) return null
  const pts = points.map(p => ({ x: p.x, y: p.y }))
  const d = pointsToPathString(pts)
  // Label anchors: three points on every segment (its midpoint, then 30% and 70% along it),
  // longest segment first (ties by segment order), so a label sits on a straight run instead of a
  // corner and a renderer has alternatives when two labels would collide; `mid` (tooltips,
  // popovers) is the longest segment's midpoint.
  const labelAnchors = segmentAnchors(pts)
  const mid = labelAnchors[0]
  const angle = Math.atan2(pts[pts.length - 1].y - pts[pts.length - 2].y, pts[pts.length - 1].x - pts[pts.length - 2].x)
  return { d, mid, angle, points: pts, isPolyline: true, labelAnchors }
}

function segmentAnchors(pts: readonly Point[]): Point[] {
  return pts.slice(1)
    .map((p, i) => ({ len: Math.abs(p.x - pts[i].x) + Math.abs(p.y - pts[i].y), a: pts[i], b: p, i }))
    .sort((a, b) => b.len - a.len || a.i - b.i)
    .flatMap(s => [0.5, 0.3, 0.7].map(t => ({ x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t })))
}

/**
 * Confines a declared bus member's label to its own branch (heimdall #398; the trunk carries no
 * label): the anchors become the branch's segment anchors and `labelPath` the branch, which label
 * placement samples instead of the whole route. `branch` is from busBranches; a branch with no
 * length leaves the label only the far end, where it is clear of nothing and so hidden at rest.
 */
export function onBusBranch(route: RoutedEdge, branch: readonly Point[]): void {
  const end = branch[0] ?? route.points[0]
  const pts = branch.length >= 2 ? branch.map(p => ({ x: p.x, y: p.y })) : [{ ...end }, { ...end }]
  route.labelPath = pts
  route.labelAnchors = segmentAnchors(pts)
}

function pointsToPathString(points: Point[]): string {
  if (points.length === 0) return ''
  const parts = [
    `M ${Math.round(points[0].x)} ${Math.round(points[0].y)}`,
    ...points.slice(1).map(p => `L ${Math.round(p.x)} ${Math.round(p.y)}`),
  ]
  return parts.join(' ')
}
