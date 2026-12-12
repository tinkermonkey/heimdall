import type { Point, EdgeEndpointRect } from './graph'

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
}

/** Default spacing (px) between parallel segments when nudging overlapping edges apart */
export const DEFAULT_TRACE_SPACING = 16

/**
 * Router contract version, read by callers that need to know how to build the obstacle set:
 *   1 — the caller removed every route endpoint from `obstacles` itself.
 *   2 — the caller passes every node rect; the router drops each route's own two endpoints
 *       (and only those) when routing that route. GraphCanvas passes all node rects.
 */
export const ROUTER_CONTRACT_VERSION = 2

/** Clearance kept between a route and any node box it detours around. */
const OBSTACLE_PADDING = 20

/** A port is kept at least this far from its node's corner when nudged along the side. */
const PORT_CORNER_MARGIN = 2

/**
 * Wraps a precomputed orthogonal polyline (e.g. from utils/orthogonalLayout) in the RoutedEdge
 * shape GraphCanvas renders: SVG path, label midpoint and end angle, same formulas as
 * routeNavigationEdge. Returns null for anything shorter than two points.
 */
export function polylineToRoutedEdge(points: readonly Point[]): RoutedEdge | null {
  if (points.length < 2) return null
  const pts = points.map(p => ({ x: p.x, y: p.y }))
  const d = pointsToPathString(pts)
  // Label anchors: three points on every segment (its midpoint, then 30% and 70% along it),
  // longest segment first (ties by segment order), so a label sits on a straight run instead of a
  // corner and a renderer has alternatives when two labels would collide; `mid` (tooltips,
  // popovers) is the longest segment's midpoint.
  const labelAnchors = pts.slice(1)
    .map((p, i) => ({ len: Math.abs(p.x - pts[i].x) + Math.abs(p.y - pts[i].y), a: pts[i], b: p, i }))
    .sort((a, b) => b.len - a.len || a.i - b.i)
    .flatMap(s => [0.5, 0.3, 0.7].map(t => ({ x: s.a.x + (s.b.x - s.a.x) * t, y: s.a.y + (s.b.y - s.a.y) * t })))
  const mid = labelAnchors[0]
  const angle = Math.atan2(pts[pts.length - 1].y - pts[pts.length - 2].y, pts[pts.length - 1].x - pts[pts.length - 2].x)
  return { d, mid, angle, points: pts, isPolyline: true, labelAnchors }
}

/**
 * Reorders a bus member's label anchors so those on a run no other member of its group draws come
 * first (its own stub into the shared trunk), the anchors on the shared trunk last. A group's
 * members overlap on the trunk by design; a label printed there stacks with its siblings' labels
 * on one line and reads as the trunk's. `others` are the polylines of the group's other members.
 * Stable within each part; a route with no private anchor keeps its order.
 */
export function preferUnsharedLabelAnchors(route: RoutedEdge, others: readonly (readonly Point[])[]): void {
  const anchors = route.labelAnchors
  if (!anchors || anchors.length < 2 || others.length === 0) return
  const eps = 0.5
  const shared = (a: Point) => others.some(pts => pts.some((q, i) => {
    if (i === 0) return false
    const p = pts[i - 1]
    if (Math.abs(p.x - q.x) < eps) return Math.abs(a.x - p.x) < eps && a.y >= Math.min(p.y, q.y) - eps && a.y <= Math.max(p.y, q.y) + eps
    if (Math.abs(p.y - q.y) < eps) return Math.abs(a.y - p.y) < eps && a.x >= Math.min(p.x, q.x) - eps && a.x <= Math.max(p.x, q.x) + eps
    return false
  }))
  const own = anchors.filter(a => !shared(a))
  if (own.length === 0 || own.length === anchors.length) return
  route.labelAnchors = [...own, ...anchors.filter(a => shared(a))]
}

export function routeNavigationEdge(
  source: EdgeEndpointRect,
  target: EdgeEndpointRect,
  obstacles: readonly EdgeEndpointRect[] = []
): RoutedEdge {
  return finishRoute(buildOrthogonalPath(source, target, withoutEndpoints(obstacles, source, target)).points)
}

/**
 * Routes multiple navigation edges at once with obstacle avoidance: each route is built
 * against the node boxes and priced against the routes already drawn (crossings, shared
 * corridors), then collinear overlapping segments of different routes are nudged apart by
 * `traceSpacing` without moving a port off its node side.
 *
 * Which route claims a corridor first decides the rest, so a batch of up to
 * MULTI_ORDER_MAX_EDGES routes is routed in three orders (as given, shortest first, longest
 * first — by Manhattan distance between centres) and the set with the lowest total cost wins
 * (ties keep the earlier order); a larger batch is routed once, as given, to bound its cost
 * (scripts/bench-router.mjs).
 */
export function routeNavigationEdges(
  edges: Array<{ id: string; source: EdgeEndpointRect; target: EdgeEndpointRect }>,
  allObstacles: readonly EdgeEndpointRect[] = [],
  traceSpacing: number = DEFAULT_TRACE_SPACING
): Map<string, RoutedEdge> {
  const endpoints = new Map<string, { source: EdgeEndpointRect; target: EdgeEndpointRect }>()
  for (const edge of edges) endpoints.set(edge.id, { source: edge.source, target: edge.target })

  const span = (e: (typeof edges)[number]) => Math.abs(e.target.x - e.source.x) + Math.abs(e.target.y - e.source.y)
  const orders = edges.length > MULTI_ORDER_MAX_EDGES
    ? [edges]
    : [edges, [...edges].sort((a, b) => span(a) - span(b)), [...edges].sort((a, b) => span(b) - span(a))]

  // Each order's cost is the sum of what its routes were chosen by (length, bends, crossings
  // with and length shared with routes drawn before them, boxes passed close by other than the
  // route's own two ends).
  // A route's free-space search (searchLanes) depends only on its two boxes and the obstacles,
  // not on the routes drawn before it, so each edge's searches run once for all three orders.
  const grid = boxGrid(allObstacles)
  const searches = new Map<(typeof edges)[number], SearchMemo>()
  const budget: SearchBudget = { pops: SEARCH_BATCH_POPS }
  let best: Map<string, Point[]> | null = null
  let bestCost = Infinity
  for (const order of orders) {
    const paths = new Map<string, Point[]>()
    const drawn = new DrawnRoutes()
    let cost = 0
    for (const edge of order) {
      let memo = searches.get(edge)
      if (!memo) searches.set(edge, (memo = new Map()))
      const route = buildOrthogonalPath(
        edge.source, edge.target, withoutEndpoints(allObstacles, edge.source, edge.target), drawn, { grid, skip: [edge.source, edge.target] }, memo, budget
      )
      cost += route.cost
      drawn.add(route.points)
      paths.set(edge.id, route.points)
    }
    if (cost < bestCost || !best) {
      best = paths
      bestCost = cost
    }
  }

  const routes = new Map<string, RoutedEdge>()
  for (const edge of edges) routes.set(edge.id, finishRoute(best!.get(edge.id)!))
  nudgeOverlappingSegments(routes, endpoints, allObstacles, traceSpacing)
  return routes
}

function finishRoute(points: Point[]): RoutedEdge {
  const route = { d: '', mid: points[0], angle: 0, points, isPolyline: true as const }
  updateRouteMetadata(route)
  return route
}

function sameRect(a: EdgeEndpointRect, b: EdgeEndpointRect): boolean {
  return a === b || (a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height)
}

/** The obstacle set for one route: every box except the route's own two endpoints. */
function withoutEndpoints(
  obstacles: readonly EdgeEndpointRect[],
  source: EdgeEndpointRect,
  target: EdgeEndpointRect
): EdgeEndpointRect[] {
  return obstacles.filter(o => !sameRect(o, source) && !sameRect(o, target))
}

// ─── nudging ────────────────────────────────────────────────────────────────

interface SegmentRef {
  id: string
  segmentIndex: number
  lo: number
  hi: number
}

/**
 * Post-processes routed edges to spread overlapping collinear segments by applying perpendicular
 * offsets, so parallel segments from different routes stay visually distinct. Overlapping
 * segments on one line form a cluster that is fanned out symmetrically around the line,
 * `traceSpacing` apart, in one assignment — the earlier pairwise nudge accumulated ±8 px per
 * pair, so four routes sharing a lane pushed one of them 32 px, into the boxes the lane was
 * routed around. A shift is applied only if it keeps every port on its node side (a first or
 * last segment can slide along the side, never off it) and does not run the route into a box.
 * Exported for tests; GraphCanvas uses it through routeNavigationEdges.
 */
export function nudgeOverlappingSegments(
  routes: Map<string, RoutedEdge>,
  endpoints: Map<string, { source: EdgeEndpointRect; target: EdgeEndpointRect }>,
  obstacles: readonly EdgeEndpointRect[],
  traceSpacing: number = DEFAULT_TRACE_SPACING
): void {
  const grid = boxGrid(obstacles)
  const horizontal = new Map<number, SegmentRef[]>()
  const vertical = new Map<number, SegmentRef[]>()

  for (const [id, route] of routes) {
    for (let i = 0; i < route.points.length - 1; i++) {
      const p1 = route.points[i]
      const p2 = route.points[i + 1]
      if (p1.x === p2.x && p1.y === p2.y) continue
      if (p1.y === p2.y) {
        const key = Math.round(p1.y)
        if (!horizontal.has(key)) horizontal.set(key, [])
        horizontal.get(key)!.push({ id, segmentIndex: i, lo: Math.min(p1.x, p2.x), hi: Math.max(p1.x, p2.x) })
      } else if (p1.x === p2.x) {
        const key = Math.round(p1.x)
        if (!vertical.has(key)) vertical.set(key, [])
        vertical.get(key)!.push({ id, segmentIndex: i, lo: Math.min(p1.y, p2.y), hi: Math.max(p1.y, p2.y) })
      }
    }
  }

  // Lines other routes hold, kept current as segments move: a shift must not land a segment on
  // (within SHARED_TOLERANCE of) another route's segment that it overlaps. Before 2026-11-05 a
  // segment shifted off one shared line could land on the next one: on a 582-node sitemap two
  // routes' slots in a row gap landed on the line a third route ran along, 1,659 px of it.
  const lines = { y: new Map<number, Array<{ id: string; segmentIndex: number }>>(), x: new Map<number, Array<{ id: string; segmentIndex: number }>>() }
  const hold = (axis: 'x' | 'y', at: number, id: string, segmentIndex: number) => {
    const key = Math.round(at)
    const list = lines[axis].get(key)
    if (list) list.push({ id, segmentIndex })
    else lines[axis].set(key, [{ id, segmentIndex }])
  }
  for (const [axis, groups] of [['y', horizontal], ['x', vertical]] as const) {
    for (const [key, segs] of groups) for (const seg of segs) hold(axis, key, seg.id, seg.segmentIndex)
  }
  const lands = (axis: 'x' | 'y', id: string, a: Point, b: Point): boolean => {
    const at = a[axis]
    const along = axis === 'y' ? 'x' : 'y'
    const lo = Math.min(a[along], b[along])
    const hi = Math.max(a[along], b[along])
    for (let key = Math.round(at) - SHARED_TOLERANCE; key <= Math.round(at) + SHARED_TOLERANCE; key++) {
      for (const other of lines[axis].get(key) ?? []) {
        if (other.id === id) continue
        const pts = routes.get(other.id)!.points
        const p = pts[other.segmentIndex]
        const q = pts[other.segmentIndex + 1]
        // Live position: the entry may be stale (that segment moved since).
        if (!q || p[axis] !== q[axis] || Math.abs(p[axis] - at) >= SHARED_TOLERANCE) continue
        if (Math.min(hi, Math.max(p[along], q[along])) - Math.max(lo, Math.min(p[along], q[along])) > 0) return true
      }
    }
    return false
  }

  for (const [axis, groups] of [['y', horizontal], ['x', vertical]] as const) {
    for (const segments of groups.values()) {
      // Clusters of mutually overlapping intervals (connected components along the line).
      const sorted = [...segments].sort((a, b) => a.lo - b.lo || a.id.localeCompare(b.id))
      let cluster: SegmentRef[] = []
      let clusterHi = -Infinity
      const clusters: SegmentRef[][] = []
      for (const seg of sorted) {
        if (cluster.length > 0 && seg.lo < clusterHi) {
          cluster.push(seg)
          clusterHi = Math.max(clusterHi, seg.hi)
        } else {
          if (cluster.length > 1) clusters.push(cluster)
          cluster = [seg]
          clusterHi = seg.hi
        }
      }
      if (cluster.length > 1) clusters.push(cluster)

      for (const members of clusters) {
        // One slot per route (a route with two collinear segments here keeps one offset).
        const ids = [...new Set(members.map(m => m.id))]
        if (ids.length < 2) continue
        // A route whose slot would run it into a box or off a port takes the nearest free
        // slot instead (mirrored first, then further out), never one another route holds.
        const taken = new Set<number>()
        ids.forEach((id, slot) => {
          const delta = (slot - (ids.length - 1) / 2) * traceSpacing
          const route = routes.get(id)!
          const ends = endpoints.get(id)!
          const own: BoxSet = { grid, skip: [ends.source, ends.target] }
          const options = [delta, -delta]
          for (let k = Math.ceil(ids.length / 2); k <= ids.length; k++) options.push(k * traceSpacing, -k * traceSpacing)
          for (const d of options) {
            if (taken.has(d)) continue
            if (d === 0) {
              taken.add(d)
              break
            }
            const segs = members.filter(m => m.id === id)
            if (!segs.every(seg => canShiftSegment(route, seg.segmentIndex, axis, d, ends))) continue
            let points = route.points
            for (const seg of segs) points = shiftedPoints(points, seg.segmentIndex, axis, d)
            if (pathHits(points, own, 0) > pathHits(route.points, own, 0)) continue
            if (segs.some(seg => lands(axis, id, points[seg.segmentIndex], points[seg.segmentIndex + 1]))) continue
            route.points = points
            updateRouteMetadata(route)
            for (const seg of segs) hold(axis, points[seg.segmentIndex][axis], id, seg.segmentIndex)
            taken.add(d)
            break
          }
        })
      }
    }
  }
}

/** Whether shifting segment `index` of `route` by `delta` along `axis` keeps both ports on their node sides. */
function canShiftSegment(
  route: RoutedEdge,
  index: number,
  axis: 'x' | 'y',
  delta: number,
  ends: { source: EdgeEndpointRect; target: EdgeEndpointRect }
): boolean {
  const last = route.points.length - 2
  if (index === 0 && !portStaysOnSide(route.points[0], ends.source, axis, delta)) return false
  if (index === last && !portStaysOnSide(route.points[last + 1], ends.target, axis, delta)) return false
  return true
}

function portStaysOnSide(port: Point, rect: EdgeEndpointRect, axis: 'x' | 'y', delta: number): boolean {
  // A port on the left/right side may slide in y within the side; one on the top/bottom side
  // may slide in x. Sliding it in the other direction would take it off the box.
  const onVerticalSide = Math.abs(Math.abs(port.x - rect.x) - rect.width / 2) < 0.01
  const onHorizontalSide = Math.abs(Math.abs(port.y - rect.y) - rect.height / 2) < 0.01
  if (axis === 'y') {
    if (!onVerticalSide) return false
    return Math.abs(port.y + delta - rect.y) <= rect.height / 2 - PORT_CORNER_MARGIN
  }
  if (!onHorizontalSide) return false
  return Math.abs(port.x + delta - rect.x) <= rect.width / 2 - PORT_CORNER_MARGIN
}

function shiftedPoints(points: Point[], index: number, axis: 'x' | 'y', delta: number): Point[] {
  return points.map((p, k) => (k === index || k === index + 1 ? (axis === 'y' ? { x: p.x, y: p.y + delta } : { x: p.x + delta, y: p.y }) : p))
}

/**
 * Updates the path string and metadata (mid, angle) of a route after points have been modified.
 */
function updateRouteMetadata(route: RoutedEdge): void {
  route.d = pointsToPathString(route.points)
  route.mid = route.points[Math.floor(route.points.length / 2)]
  const n = route.points.length
  route.angle = n >= 2
    ? Math.atan2(route.points[n - 1].y - route.points[n - 2].y, route.points[n - 1].x - route.points[n - 2].x)
    : 0
}

// ─── path construction ──────────────────────────────────────────────────────

type Side = 'left' | 'right' | 'top' | 'bottom'

function portOn(rect: EdgeEndpointRect, side: Side): Point {
  switch (side) {
    case 'left': return { x: rect.x - rect.width / 2, y: rect.y }
    case 'right': return { x: rect.x + rect.width / 2, y: rect.y }
    case 'top': return { x: rect.x, y: rect.y - rect.height / 2 }
    case 'bottom': return { x: rect.x, y: rect.y + rect.height / 2 }
  }
}

function hSegmentIntersectsBox(x1: number, x2: number, y: number, box: EdgeEndpointRect, padding: number = 0): boolean {
  const boxLeft = box.x - box.width / 2 - padding
  const boxRight = box.x + box.width / 2 + padding
  const boxTop = box.y - box.height / 2 - padding
  const boxBottom = box.y + box.height / 2 + padding
  // Strict: a lane that runs exactly `padding` outside a box is clear of it.
  return y > boxTop && y < boxBottom && Math.min(x1, x2) < boxRight && Math.max(x1, x2) > boxLeft
}

function vSegmentIntersectsBox(x: number, y1: number, y2: number, box: EdgeEndpointRect, padding: number = 0): boolean {
  const boxLeft = box.x - box.width / 2 - padding
  const boxRight = box.x + box.width / 2 + padding
  const boxTop = box.y - box.height / 2 - padding
  const boxBottom = box.y + box.height / 2 + padding
  return x > boxLeft && x < boxRight && Math.min(y1, y2) < boxBottom && Math.max(y1, y2) > boxTop
}

/**
 * Calls `fn` for each box of `boxes` that may lie within the area (all of them for a plain
 * list), until `fn` returns true.
 */
function someBoxNear(boxes: Boxes, x1: number, y1: number, x2: number, y2: number, fn: (box: EdgeEndpointRect) => boolean | void): void {
  if (!('grid' in boxes)) {
    for (const box of boxes) if (fn(box)) return
    return
  }
  const { grid, skip } = boxes
  grid.visit(x1, y1, x2, y2, box => {
    for (const s of skip) if (sameRect(box, s)) return false
    return fn(box)
  })
}

function segmentHitsBox(a: Point, b: Point, box: EdgeEndpointRect, padding: number): boolean {
  return a.y === b.y ? hSegmentIntersectsBox(a.x, b.x, a.y, box, padding) : vSegmentIntersectsBox(a.x, a.y, b.y, box, padding)
}

/**
 * Number of (segment, obstacle) pairs where a segment of the path crosses a padded obstacle
 * box. Stops counting as soon as the count exceeds `limit` (the caller only needs to know that).
 */
function pathHits(points: Point[], boxes: Boxes, padding: number, limit = Infinity): number {
  let hits = 0
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    if (a.x === b.x && a.y === b.y) continue
    someBoxNear(boxes, Math.min(a.x, b.x) - padding, Math.min(a.y, b.y) - padding, Math.max(a.x, b.x) + padding, Math.max(a.y, b.y) + padding, box => {
      if (segmentHitsBox(a, b, box, padding)) hits++
      return hits > limit
    })
    if (hits > limit) break
  }
  return hits
}

// ─── spatial indexes ────────────────────────────────────────────────────────
// Every candidate route is checked against every box and priced against every route already
// drawn; done linearly that made a batch quadratic-times-candidates (400 boxes, 400 routes:
// 3.6 s). A uniform grid answers "what is near this segment" with the same results.

/** Grid cell size (px): a few card widths, so a short segment touches one or two cells. */
const GRID_CELL = 200

const cellOf = (v: number) => Math.floor(v / GRID_CELL)

/** Items bucketed by the grid cells their bounding box overlaps; `visit` sees each once per call. */
class Grid<T> {
  private cells = new Map<number, Array<{ item: T; seen: number }>>()
  private round = 0

  private static key(cx: number, cy: number): number {
    return (cx + 32768) * 65536 + (cy + 32768)
  }

  insert(item: T, x1: number, y1: number, x2: number, y2: number): void {
    const entry = { item, seen: 0 }
    for (let cx = cellOf(x1); cx <= cellOf(x2); cx++) {
      for (let cy = cellOf(y1); cy <= cellOf(y2); cy++) {
        const key = Grid.key(cx, cy)
        const cell = this.cells.get(key)
        if (cell) cell.push(entry)
        else this.cells.set(key, [entry])
      }
    }
  }

  /** Calls `fn` once for each item that may lie within the area, until `fn` returns true. */
  visit(x1: number, y1: number, x2: number, y2: number, fn: (item: T) => boolean | void): void {
    const round = ++this.round
    for (let cx = cellOf(x1); cx <= cellOf(x2); cx++) {
      for (let cy = cellOf(y1); cy <= cellOf(y2); cy++) {
        const cell = this.cells.get(Grid.key(cx, cy))
        if (!cell) continue
        for (const entry of cell) {
          if (entry.seen === round) continue
          entry.seen = round
          if (fn(entry.item)) return
        }
      }
    }
  }
}

/** The node boxes in a grid, minus the boxes in `skip` (one route's endpoints, by value). */
interface BoxSet {
  grid: Grid<EdgeEndpointRect>
  skip: readonly EdgeEndpointRect[]
}

type Boxes = readonly EdgeEndpointRect[] | BoxSet

function boxGrid(boxes: readonly EdgeEndpointRect[]): Grid<EdgeEndpointRect> {
  const grid = new Grid<EdgeEndpointRect>()
  for (const b of boxes) grid.insert(b, b.x - b.width / 2, b.y - b.height / 2, b.x + b.width / 2, b.y + b.height / 2)
  return grid
}

interface Segment {
  a: Point
  b: Point
}

/** Segments of the routes drawn so far in a batch, queryable by area. */
class DrawnRoutes {
  private grid = new Grid<Segment>()

  add(points: readonly Point[]): void {
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i]
      const b = points[i + 1]
      this.grid.insert({ a, b }, Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y))
    }
  }

  /** Calls `fn` for each drawn segment whose box may come within `margin` of segment a-b's. */
  forEachNear(a: Point, b: Point, margin: number, fn: (s: Segment) => void): void {
    this.grid.visit(Math.min(a.x, b.x) - margin, Math.min(a.y, b.y) - margin, Math.max(a.x, b.x) + margin, Math.max(a.y, b.y) + margin, fn)
  }
}

function dropDuplicatePoints(points: Point[]): Point[] {
  const out: Point[] = []
  for (const p of points) {
    const last = out[out.length - 1]
    if (!last || last.x !== p.x || last.y !== p.y) out.push(p)
  }
  return out
}

/** A bend costs as much as this much extra route length (px) when candidates are ranked. */
const BEND_COST = 40

/** Crossing a route already drawn costs as much as this much extra route length (px). */
const CROSSING_COST = 250

/**
 * Hard clearance a candidate must keep from every box. Lanes past boxes are still placed
 * OBSTACLE_PADDING out; a lane through a gap between two boxes sits in its middle and only has
 * to clear this, so a 30-40 px gap (common between a page's fan and the next page) is usable.
 */
const MIN_CLEARANCE = 10

/** Each (segment, box) pair closer than OBSTACLE_PADDING (but clear of MIN_CLEARANCE) costs this. */
const NEAR_BOX_COST = 30

/** Parallel segments of different routes closer than this count as sharing a corridor. */
const SHARED_TOLERANCE = 8

/** Running along a route already drawn costs this much per px of shared length (on top of length). */
const OVERLAP_COST = 2

/** Shortest first and last leg of a bent route: a shorter stub reads as arriving at the box's corner. */
const MIN_STUB = 10

/** Lanes per axis a route tries, nearest the route first. */
const MAX_LANES = 12

/** Horizontal lanes the off-centre one-lane detours try, nearest the route first. */
const MAX_OFF_CENTRE_LANES = 4

/** Lanes per axis that the three-bend combinations try, nearest the route first. */
const MAX_COMBO_LANES = 4

/** Above this many routes a batch is routed in one order instead of three. */
const MULTI_ORDER_MAX_EDGES = 24

/** Drops repeated points and the middle point of three collinear ones. */
function simplifyPath(points: Point[]): Point[] {
  const out: Point[] = []
  for (const p of dropDuplicatePoints(points)) {
    const n = out.length
    if (n >= 2) {
      const a = out[n - 2]
      const b = out[n - 1]
      if ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y)) {
        out[n - 1] = p
        continue
      }
    }
    out.push(p)
  }
  return out
}

/** The side of `rect` a boundary point sits on. */
function sideOfPort(p: Point, rect: EdgeEndpointRect): Side {
  const dl = Math.abs(p.x - (rect.x - rect.width / 2))
  const dr = Math.abs(p.x - (rect.x + rect.width / 2))
  const dt = Math.abs(p.y - (rect.y - rect.height / 2))
  const db = Math.abs(p.y - (rect.y + rect.height / 2))
  const m = Math.min(dl, dr, dt, db)
  return m === dl ? 'left' : m === dr ? 'right' : m === dt ? 'top' : 'bottom'
}

/** Whether the path leaves its source and enters its target perpendicular to the port's side. */
function portsMatchPath(points: Point[], source: EdgeEndpointRect, target: EdgeEndpointRect): boolean {
  if (points.length < 2) return false
  const [a, b] = points
  const outward = (side: Side, from: Point, to: Point): boolean => {
    switch (side) {
      case 'left': return from.y === to.y && to.x < from.x
      case 'right': return from.y === to.y && to.x > from.x
      case 'top': return from.x === to.x && to.y < from.y
      case 'bottom': return from.x === to.x && to.y > from.y
    }
  }
  const y = points[points.length - 2]
  const z = points[points.length - 1]
  // Arriving at the target = leaving it backwards along the last segment.
  return outward(sideOfPort(a, source), a, b) && outward(sideOfPort(z, target), z, y)
}

/** Segments that run into the route's own endpoints (anything but the first leg into the source, the last into the target). */
function ownEndpointHits(points: Point[], source: EdgeEndpointRect, target: EdgeEndpointRect): number {
  let hits = 0
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    const boxes = [i > 0 ? source : null, i < points.length - 2 ? target : null]
    for (const box of boxes) {
      if (!box) continue
      if (a.y === b.y ? hSegmentIntersectsBox(a.x, b.x, a.y, box) : vSegmentIntersectsBox(a.x, a.y, b.y, box)) hits++
    }
  }
  return hits
}

/** Whether a bent route's first and last legs are at least MIN_STUB long. */
function stubsLongEnough(points: Point[]): boolean {
  if (points.length <= 2) return true
  const leg = (a: Point, b: Point) => Math.abs(b.x - a.x) + Math.abs(b.y - a.y)
  const n = points.length
  return leg(points[0], points[1]) >= MIN_STUB && leg(points[n - 2], points[n - 1]) >= MIN_STUB
}

/**
 * How a path meets the routes already drawn: proper crossings, and the length it shares with
 * them (parallel, overlapping segments within SHARED_TOLERANCE). Only drawn segments near each
 * segment of the path can do either, so only those are looked at.
 */
function priceAgainstDrawn(points: Point[], drawn: DrawnRoutes): { crossings: number; shared: number } {
  let crossings = 0
  let shared = 0
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]
    const b = points[i + 1]
    drawn.forEachNear(a, b, SHARED_TOLERANCE, ({ a: c, b: d }) => {
      if (a.y === b.y && c.y === d.y && Math.abs(a.y - c.y) < SHARED_TOLERANCE) {
        shared += Math.max(0, Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) - Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)))
      } else if (a.x === b.x && c.x === d.x && Math.abs(a.x - c.x) < SHARED_TOLERANCE) {
        shared += Math.max(0, Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) - Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)))
      }
      const h1 = a.y === b.y
      const h2 = c.y === d.y
      if (h1 === h2) return
      const [h, hEnd, v, vEnd] = h1 ? [a, b, c, d] : [c, d, a, b]
      if (
        v.x > Math.min(h.x, hEnd.x) && v.x < Math.max(h.x, hEnd.x) &&
        h.y > Math.min(v.y, vEnd.y) && h.y < Math.max(v.y, vEnd.y)
      ) crossings++
    })
  }
  return { crossings, shared }
}

function pathLength(points: Point[]): number {
  let total = 0
  for (let i = 0; i < points.length - 1; i++) total += Math.abs(points[i + 1].x - points[i].x) + Math.abs(points[i + 1].y - points[i].y)
  return total
}

/**
 * Lane coordinates along `axis` through the free space between `boxes` (each padded): the
 * middle of every gap between merged box intervals, plus just outside the outermost ones. Only
 * boxes whose extent on the other axis overlaps [lo, hi] — the run the lane connects across —
 * count, so the gaps of one row are not closed by the boxes of another.
 */
function gapLanes(axis: 'x' | 'y', boxes: readonly EdgeEndpointRect[], lo: number, hi: number, padding: number): number[] {
  const size = (b: EdgeEndpointRect) => (axis === 'x' ? b.width : b.height)
  const crossSize = (b: EdgeEndpointRect) => (axis === 'x' ? b.height : b.width)
  const cross = (b: EdgeEndpointRect) => (axis === 'x' ? b.y : b.x)
  const intervals = boxes
    .filter(b => cross(b) + crossSize(b) / 2 > lo && cross(b) - crossSize(b) / 2 < hi)
    .map(b => [b[axis] - size(b) / 2 - padding, b[axis] + size(b) / 2 + padding] as [number, number])
    .sort((p, q) => p[0] - q[0])
  if (intervals.length === 0) return []
  const merged: Array<[number, number]> = []
  for (const iv of intervals) {
    const last = merged[merged.length - 1]
    if (last && iv[0] <= last[1]) last[1] = Math.max(last[1], iv[1])
    else merged.push([iv[0], iv[1]])
  }
  const lanes = [merged[0][0], merged[merged.length - 1][1]]
  for (let i = 0; i < merged.length - 1; i++) lanes.push((merged[i][1] + merged[i + 1][0]) / 2)
  return lanes
}

/**
 * Builds the orthogonal path between two boxes. Candidates: the direct runs and both L shapes;
 * one-lane detours (down/up to a horizontal lane and across, or out sideways to a vertical lane
 * and along) on lanes past the blocking boxes, past everything, and through the free gaps
 * between boxes; and three-bend combinations of a horizontal and a vertical lane. Every
 * candidate's ports match the direction the path leaves and arrives in, and its segments are
 * checked against the obstacles (MIN_CLEARANCE) and against its own two endpoints.
 *
 * A bent candidate whose first or last leg is shorter than MIN_STUB is dropped (it reads as
 * arriving at the box's corner). Among the clear candidates the cheapest wins: length +
 * BEND_COST per bend + CROSSING_COST per crossing with a route already drawn (`drawn`) +
 * OVERLAP_COST per px run along one + NEAR_BOX_COST per box passed closer than OBSTACLE_PADDING. If none is clear, a
 * search through the free space (searchLanes); if that finds nothing either, the one crossing the
 * fewest boxes. Before 2026-11-04 the first clear candidate won and lanes existed only at the
 * extremes of the obstacles, so a route whose straight run was blocked by one box in a row of
 * boxes went around the whole drawing even when a gap in that row was free (heimdall test page:
 * Dashboard → Settings, directly below it, ran out to the canvas's left edge and back).
 */
function buildOrthogonalPath(
  source: EdgeEndpointRect,
  target: EdgeEndpointRect,
  obstacles: readonly EdgeEndpointRect[],
  drawn: DrawnRoutes = new DrawnRoutes(),
  boxSet?: BoxSet,
  searchMemo: SearchMemo = new Map(),
  budget: SearchBudget = { pops: SEARCH_BATCH_POPS }
): { points: Point[]; cost: number } {
  const padding = OBSTACLE_PADDING
  const dx = target.x - source.x
  const dy = target.y - source.y
  const hSide = (from: Point | EdgeEndpointRect, to: Point | EdgeEndpointRect): Side => (to.x >= from.x ? 'right' : 'left')
  const vSide = (from: Point | EdgeEndpointRect, to: Point | EdgeEndpointRect): Side => (to.y >= from.y ? 'bottom' : 'top')
  const opposite = (side: Side): Side => ({ left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const)[side]

  if (dx === 0 && dy === 0) {
    return { points: [portOn(source, 'right'), portOn(target, 'right')], cost: 0 }
  }

  const candidates: Point[][] = []

  // Direct connections: same row or column.
  if (dy === 0) candidates.push([portOn(source, hSide(source, target)), portOn(target, opposite(hSide(source, target)))])
  if (dx === 0) candidates.push([portOn(source, vSide(source, target)), portOn(target, opposite(vSide(source, target)))])

  if (dx !== 0 && dy !== 0) {
    // Horizontal-first L: leave sideways, arrive from above/below.
    const exitH = portOn(source, hSide(source, target))
    const entryV = portOn(target, opposite(vSide(source, target)))
    candidates.push([exitH, { x: entryV.x, y: exitH.y }, entryV])
    // Vertical-first L: leave up/down, arrive sideways.
    const exitV = portOn(source, vSide(source, target))
    const entryH = portOn(target, opposite(hSide(source, target)))
    candidates.push([exitV, { x: exitV.x, y: entryH.y }, entryH])
  }

  // Lanes just outside a set of boxes: above/below, left/right.
  const hLanes = (boxes: readonly EdgeEndpointRect[]): number[] => {
    if (boxes.length === 0) return []
    const above = Math.min(...boxes.map(o => o.y - o.height / 2)) - padding
    const below = Math.max(...boxes.map(o => o.y + o.height / 2)) + padding
    return [above, below]
  }
  const vLanes = (boxes: readonly EdgeEndpointRect[]): number[] => {
    if (boxes.length === 0) return []
    const left = Math.min(...boxes.map(o => o.x - o.width / 2)) - padding
    const right = Math.max(...boxes.map(o => o.x + o.width / 2)) + padding
    return [left, right]
  }
  const hLanePath = (laneY: number): Point[] => {
    const exit = portOn(source, vSide(source, { x: source.x, y: laneY }))
    const entry = portOn(target, vSide(target, { x: target.x, y: laneY }))
    return [exit, { x: exit.x, y: laneY }, { x: entry.x, y: laneY }, entry]
  }
  const vLanePath = (laneX: number): Point[] => {
    const exit = portOn(source, hSide(source, { x: laneX, y: source.y }))
    const entry = portOn(target, hSide(target, { x: laneX, y: target.y }))
    return [exit, { x: laneX, y: exit.y }, { x: laneX, y: entry.y }, entry]
  }

  // Lanes past the boxes that block the direct horizontal / vertical run, past everything, and
  // through the gaps between the boxes the lane's own run passes (sources and targets included).
  const sourceExitH = portOn(source, hSide(source, target))
  const onHRun = obstacles.filter(o => hSegmentIntersectsBox(sourceExitH.x, target.x, source.y, o, padding))
  const sourceExitV = portOn(source, vSide(source, target))
  const onVRun = obstacles.filter(o => vSegmentIntersectsBox(source.x, sourceExitV.y, target.y, o, padding))
  const everything = [...obstacles, source, target]
  const xLo = Math.min(source.x, target.x)
  const xHi = Math.max(source.x, target.x)
  const yLo = Math.min(source.y, target.y)
  const yHi = Math.max(source.y, target.y)
  const byDistance = (centre: number) => (a: number, b: number) => Math.abs(a - centre) - Math.abs(b - centre) || a - b
  // Lanes past the blockers and past everything are always tried (they are a blocked route's
  // way around); of the gap lanes only the MAX_LANES nearest, since far ones lose on length
  // anyway and every lane multiplies the candidates below (a 400-box grid has ~50 per route).
  const lanes = (outer: number[], gaps: number[], centre: number) => {
    const keep = new Set(outer)
    let gapCount = 0
    return [...new Set([...outer, ...gaps])].sort(byDistance(centre)).filter(l => keep.has(l) || gapCount++ < MAX_LANES)
  }
  const laneYs = lanes([...hLanes(onHRun), ...hLanes(obstacles)], gapLanes('y', everything, xLo, xHi, MIN_CLEARANCE), (source.y + target.y) / 2)
  const laneXs = lanes([...vLanes(onVRun), ...vLanes(obstacles)], gapLanes('x', everything, yLo, yHi, MIN_CLEARANCE), (source.x + target.x) / 2)
  for (const laneY of laneYs) candidates.push(hLanePath(laneY))
  for (const laneX of laneXs) candidates.push(vLanePath(laneX))

  // The same one-lane detours leaving / entering the top or bottom side off-centre, at a gap
  // lane inside the box's span, so the first or last leg can drop straight through a gap of
  // the row next to it instead of from the side's middle into a box.
  // Also one trace spacing either side of the centre, so a second route into the same side can
  // arrive beside the first instead of sharing its corridor.
  const offCentre = (rect: EdgeEndpointRect) =>
    [...new Set([...laneXs, rect.x - DEFAULT_TRACE_SPACING, rect.x + DEFAULT_TRACE_SPACING])]
      .filter(x => x > rect.x - rect.width / 2 + MIN_STUB && x < rect.x + rect.width / 2 - MIN_STUB && x !== rect.x)
  const firstDetour = candidates.length
  const sourceXs = [source.x, ...offCentre(source)]
  const targetXs = [target.x, ...offCentre(target)]
  for (const laneY of laneYs.slice(0, MAX_OFF_CENTRE_LANES)) {
    const exitY = portOn(source, vSide(source, { x: source.x, y: laneY })).y
    const entryY = portOn(target, vSide(target, { x: target.x, y: laneY })).y
    for (const ex of sourceXs) {
      for (const tx of targetXs) {
        if (ex === source.x && tx === target.x) continue
        candidates.push([{ x: ex, y: exitY }, { x: ex, y: laneY }, { x: tx, y: laneY }, { x: tx, y: entryY }])
      }
    }
  }

  // Straight shots off-centre: when the two boxes overlap in x (or y), a straight vertical (or
  // horizontal) run anywhere in the shared span, through a gap of the boxes between them. The
  // centre-to-centre run above only exists when the centres line up (heimdall test page:
  // Dashboard and Settings overlap by 70 px, and a gap in the row between them sits inside it).
  const sharedSpan = (lo1: number, hi1: number, lo2: number, hi2: number) => [Math.max(lo1, lo2) + MIN_STUB, Math.min(hi1, hi2) - MIN_STUB]
  const [sxLo, sxHi] = sharedSpan(source.x - source.width / 2, source.x + source.width / 2, target.x - target.width / 2, target.x + target.width / 2)
  if (sxLo <= sxHi && dy !== 0) {
    const fromY = source.y + Math.sign(dy) * source.height / 2
    const toY = target.y - Math.sign(dy) * target.height / 2
    const between = obstacles.filter(o => o.y > Math.min(source.y, target.y) && o.y < Math.max(source.y, target.y))
    for (const x of [...gapLanes('x', between, Math.min(fromY, toY), Math.max(fromY, toY), MIN_CLEARANCE), (sxLo + sxHi) / 2]) {
      if (x >= sxLo && x <= sxHi) candidates.push([{ x, y: fromY }, { x, y: toY }])
    }
  }
  const [syLo, syHi] = sharedSpan(source.y - source.height / 2, source.y + source.height / 2, target.y - target.height / 2, target.y + target.height / 2)
  if (syLo <= syHi && dx !== 0) {
    const fromX = source.x + Math.sign(dx) * source.width / 2
    const toX = target.x - Math.sign(dx) * target.width / 2
    const between = obstacles.filter(o => o.x > Math.min(source.x, target.x) && o.x < Math.max(source.x, target.x))
    for (const y of [...gapLanes('y', between, Math.min(fromX, toX), Math.max(fromX, toX), MIN_CLEARANCE), (syLo + syHi) / 2]) {
      if (y >= syLo && y <= syHi) candidates.push([{ x: fromX, y }, { x: toX, y }])
    }
  }

  // The winner is the candidate with the fewest hits, then the lowest cost, then the earliest
  // tried. Length + bends is a lower bound on a candidate's cost, so candidates are priced
  // cheapest bound first and, once a clear one is found, the rest are skipped as soon as their
  // bound alone exceeds the best cost — the same winner as pricing every one of them.
  const boxes = boxSet ?? obstacles
  let best: { points: Point[]; index: number } | null = null
  let bestHits = Infinity
  let bestCost = Infinity
  const consider = (batch: Point[][], firstIndex: number) => {
    const ranked: Array<{ points: Point[]; index: number; bound: number }> = []
    batch.forEach((candidate, i) => {
      const points = simplifyPath(candidate)
      const bound = pathLength(points) + BEND_COST * (points.length - 2)
      if (bestHits === 0 && bound > bestCost) return
      if (points.length >= 2 && portsMatchPath(points, source, target) && stubsLongEnough(points)) ranked.push({ points, index: firstIndex + i, bound })
    })
    ranked.sort((p, q) => p.bound - q.bound || p.index - q.index)
    for (const c of ranked) {
      if (bestHits === 0 && c.bound > bestCost) break
      // Counting stops once the candidate has more hits than the best, which already rejects it.
      const own = ownEndpointHits(c.points, source, target)
      if (own > bestHits) continue
      const hits = own + pathHits(c.points, boxes, MIN_CLEARANCE, bestHits - own)
      if (hits > bestHits) continue
      const { crossings, shared } = priceAgainstDrawn(c.points, drawn)
      const cost = c.bound + CROSSING_COST * crossings + OVERLAP_COST * shared + NEAR_BOX_COST * pathHits(c.points, boxes, padding)
      if (hits < bestHits || cost < bestCost || (cost === bestCost && c.index < best!.index)) {
        best = c
        bestHits = hits
        bestCost = cost
      }
    }
  }
  // Simple shapes first: a clear one bounds the cost, and that prunes most of the detours.
  consider(candidates.slice(0, firstDetour), 0)
  consider(candidates.slice(firstDetour), firstDetour)

  // Three-bend combinations of a horizontal and a vertical lane, for the case no single lane
  // clears (e.g. a target directly below another box, reached from a source whose row is full):
  // up/down to the lane, across to the vertical lane, down/up to the target's row, and in from
  // the side — or the mirrored order. The lanes already run clear across the route's span; the
  // legs that hit boxes are the first and the last, so each shape tries the MAX_COMBO_LANES lanes
  // nearest the end whose leg runs to them (not the nearest the route's middle, which in a dense
  // grid left blocked routes no way out).
  {
    const nearest = (ls: number[], to: number) => [...ls].sort(byDistance(to)).slice(0, MAX_COMBO_LANES)
    const combos: Point[][] = []
    for (const laneY of nearest(laneYs, source.y)) {
      for (const laneX of nearest(laneXs, target.x)) {
        const exitV = portOn(source, vSide(source, { x: source.x, y: laneY }))
        const entryH = portOn(target, hSide(target, { x: laneX, y: target.y }))
        combos.push([exitV, { x: exitV.x, y: laneY }, { x: laneX, y: laneY }, { x: laneX, y: entryH.y }, entryH])
      }
    }
    for (const laneX of nearest(laneXs, source.x)) {
      for (const laneY of nearest(laneYs, target.y)) {
        const exitH = portOn(source, hSide(source, { x: laneX, y: source.y }))
        const entryV = portOn(target, vSide(target, { x: target.x, y: laneY }))
        combos.push([exitH, { x: laneX, y: exitH.y }, { x: laneX, y: laneY }, { x: entryV.x, y: laneY }, entryV])
      }
    }
    consider(combos, candidates.length)
  }

  // No shape above is clear: search the free space instead (searchLanes), first near the two
  // boxes, then over the whole drawing — only when the first search looked everywhere in its
  // window and found nothing. The shapes have at most three bends and lanes clear over the route's
  // whole span, so in a drawing of many rows a route between rows far apart had no clear
  // candidate and took the one crossing the fewest boxes (2026-11-05, 582-node synthetic sitemap:
  // 26 segments through boxes, and one route sent round the drawing at 8x its Manhattan
  // distance). Also, near the two boxes only, when the cheapest clear shape is a detour
  // (detourWorthSearching): it goes out round the obstacles and back (same sitemap: a route out
  // to the drawing's bottom and left edges at 2.9x). Other routes do not pay for the search.
  const detoured = best !== null && detourWorthSearching(source, target, pathLength((best as { points: Point[] }).points))
  if (bestHits > 0 || detoured) {
    for (const margin of bestHits > 0 ? [SEARCH_MARGIN, Infinity] : [SEARCH_MARGIN]) {
      let found = searchMemo.get(margin)
      if (!found) searchMemo.set(margin, (found = searchLanes(source, target, obstacles, margin, budget)))
      if (found.points) consider([found.points], Number.MAX_SAFE_INTEGER)
      if (bestHits === 0 || !found.widen) break
    }
  }

  // No candidate fits its ports (only degenerate, zero-size boxes): the first direct or L shape,
  // which is still orthogonal.
  const chosen = best as { points: Point[] } | null
  if (!chosen) return { points: simplifyPath(candidates[0]), cost: Infinity }
  return { points: chosen.points, cost: bestCost }
}

/** How far (px) past the two boxes searchLanes looks first, before searching the whole drawing. */
const SEARCH_MARGIN = 300

/**
 * searchLanes weights its heuristic by this (a hair over 1): among the many equally short
 * staircases between two points it then follows the one nearest the target instead of
 * expanding all of them. The route it returns may cost up to 0.1% more than the cheapest.
 */
const H_TIE = 1.001

/**
 * What an off-centre port costs searchLanes (px of length). With H_TIE the search may return a
 * route up to 0.1% over the cheapest, so this loses a tie with the side's middle for routes up to
 * 4,000 px; a longer route may leave off-centre where the middle was as short.
 */
const OFF_CENTRE_PORT_COST = 4

/**
 * What searchLanes adds per px a step runs within OBSTACLE_PADDING of a box (it must stay
 * MIN_CLEARANCE clear): a lane through the middle of a gap beats one along a box at
 * MIN_CLEARANCE that is as short. Before 2026-11-05 cost was length and bends only, and the
 * tie-break toward the target ran routes along the target's stub line, 10 px off a row of boxes.
 */
const NEAR_BOX_STEP_COST = 1

/** A clear route longer than this many times the gap between its two boxes may be searched for a better one (detourWorthSearching). */
const SEARCH_DETOUR = 1.5

/** Largest search grid (lane coordinates x by y) searchLanes builds; a larger one gives up. */
const SEARCH_MAX_POINTS = 400_000

/**
 * Most states one searchLanes call expands before it gives up. A failed search otherwise expands
 * its whole window: up to 1.6 M states for a target nothing can reach. The longest successful
 * search on the 500-node Stage 3 sitemap expands about 55,000.
 */
const SEARCH_MAX_POPS = 200_000

/**
 * Most states all of a batch's searches expand together (routeNavigationEdges); once spent, the
 * batch's remaining routes take their best shape without searching. GraphCanvas routes on every
 * drag and re-measure, so this bounds what a layout full of unreachable boxes costs (10 routes
 * into a box ringed 40 px out, room to arrive and no way in, among 196 boxes: about 200 ms, where
 * each search had expanded its whole window). The 500-node Stage 3 sitemap's 22 searches expand
 * about 370,000.
 */
const SEARCH_BATCH_POPS = 1_000_000

/** States a batch's searches may still expand. */
interface SearchBudget {
  pops: number
}

/** searchLanes calls so far (tests read it to check a layout does not search). */
export const searchStats = { calls: 0 }

/** A searchLanes result; `widen`: it looked everywhere in its window, so a larger one may find a route. */
interface SearchResult {
  points: Point[] | null
  widen: boolean
}

/** One route's searchLanes results by margin, reused across the batch's routing orders. */
type SearchMemo = Map<number, SearchResult>

/**
 * A clear route is searched for a better one only when it is also this much (px) longer than the
 * shortest route between the two boxes' ports could be: at least going out past a box and back
 * (two bends, OBSTACLE_PADDING out and in).
 */
const SEARCH_DETOUR_EXCESS = 2 * BEND_COST + 2 * OBSTACLE_PADDING

/**
 * Whether a clear route of `length` is enough of a detour to search for a shorter one: more than
 * SEARCH_DETOUR times the gap between the two boxes, and more than SEARCH_DETOUR_EXCESS longer
 * than the shortest route between their ports could be. Ports sit on the middles of the left and
 * right sides and anywhere along the top and bottom (MIN_STUB from the corners), so that bound is
 * the least Manhattan distance between two such ports. Before 2026-11-05 the gap alone decided,
 * which a route between ports never reaches: two 160x40 diagonal neighbours 30 / 40 px apart
 * have a 70 px gap and a 110 px Z (the port bound is 90), and every such route searched for
 * nothing (20x20 grid: 133 of 133 routes, 10.9 -> 16.8 ms).
 */
function detourWorthSearching(source: EdgeEndpointRect, target: EdgeEndpointRect, length: number): boolean {
  const boxGap = (d: number, a: number, b: number) => Math.max(0, Math.abs(d) - (a + b) / 2)
  const gap = boxGap(target.x - source.x, source.width, target.width) + boxGap(target.y - source.y, source.height, target.height)
  if (gap <= 0 || length <= SEARCH_DETOUR * gap) return false
  const spans = (r: EdgeEndpointRect) => {
    const l = r.x - r.width / 2
    const rt = r.x + r.width / 2
    const t = r.y - r.height / 2
    const b = r.y + r.height / 2
    const [x1, x2] = l + MIN_STUB <= rt - MIN_STUB ? [l + MIN_STUB, rt - MIN_STUB] : [r.x, r.x]
    return [
      { x1: l, x2: l, y1: r.y, y2: r.y }, { x1: rt, x2: rt, y1: r.y, y2: r.y },
      { x1, x2, y1: t, y2: t }, { x1, x2, y1: b, y2: b },
    ]
  }
  const apart = (lo1: number, hi1: number, lo2: number, hi2: number) => Math.max(0, lo1 - hi2, lo2 - hi1)
  let shortest = Infinity
  for (const p of spans(source)) {
    for (const q of spans(target)) shortest = Math.min(shortest, apart(p.x1, p.x2, q.x1, q.x2) + apart(p.y1, p.y2, q.y1, q.y2))
  }
  return length - shortest > SEARCH_DETOUR_EXCESS
}

/**
 * Lane coordinates along one axis for searchLanes: OBSTACLE_PADDING outside each box, the middle
 * of the gap from each box to the next box edge beyond it, the middle of the gap from each box
 * to the nearest box beyond it in the same row (column) when that gap is too narrow for the
 * OBSTACLE_PADDING lanes, and the route's own stub coordinates. The next box edge alone missed
 * gaps: in a 20-40 px gap of one row an edge of a box in another row is the next edge, and the
 * gap's middle was never a lane.
 */
function searchCoordinates(axis: 'x' | 'y', boxes: readonly EdgeEndpointRect[], extra: number[], lo: number, hi: number): number[] {
  const size = (b: EdgeEndpointRect) => (axis === 'x' ? b.width : b.height)
  const cross = (b: EdgeEndpointRect) => (axis === 'x' ? b.y : b.x)
  const crossSize = (b: EdgeEndpointRect) => (axis === 'x' ? b.height : b.width)
  const byLo = boxes.map(b => ({ b, lo: b[axis] - size(b) / 2 })).sort((p, q) => p.lo - q.lo)
  const los = byLo.map(e => e.lo)
  const out = [...extra]
  for (const b of boxes) {
    const bLo = b[axis] - size(b) / 2
    const bHi = b[axis] + size(b) / 2
    out.push(bLo - OBSTACLE_PADDING, bHi + OBSTACLE_PADDING)
    // First box edge past this box's far edge (binary search).
    let l = 0
    let r = los.length
    while (l < r) {
      const m = (l + r) >> 1
      if (los[m] <= bHi) l = m + 1
      else r = m
    }
    if (l < los.length && los[l] - bHi >= 2 * MIN_CLEARANCE) out.push((bHi + los[l]) / 2)
    // Nearest box past this one in the same row, if closer than 2 * OBSTACLE_PADDING (a wider
    // gap has the lanes OBSTACLE_PADDING out of its two sides).
    for (let k = l; k < byLo.length && byLo[k].lo < bHi + 2 * OBSTACLE_PADDING; k++) {
      const o = byLo[k].b
      if (Math.abs(cross(o) - cross(b)) >= (crossSize(o) + crossSize(b)) / 2 + 2 * MIN_CLEARANCE) continue
      if (byLo[k].lo - bHi >= 2 * MIN_CLEARANCE) out.push((bHi + byLo[k].lo) / 2)
      break
    }
  }
  return [...new Set(out.filter(v => v >= lo && v <= hi))].sort((a, b) => a - b)
}

/**
 * Cheapest orthogonal route (length + BEND_COST per bend + NEAR_BOX_STEP_COST per px run within
 * OBSTACLE_PADDING of a box) from a side of `source` to a side of `target` through lanes clear of
 * every box by MIN_CLEARANCE: A* over the grid of lane coordinates (searchCoordinates) within
 * `margin` of the two boxes. Each route leaves and arrives perpendicular to a side, with a
 * MIN_CLEARANCE stub. No route when there is none, when every stub of either box is closer than
 * MIN_CLEARANCE to another box (checked before searching), or when the grid would exceed
 * SEARCH_MAX_POINTS, the search SEARCH_MAX_POPS, or the batch's `budget`.
 */
function searchLanes(
  source: EdgeEndpointRect,
  target: EdgeEndpointRect,
  obstacles: readonly EdgeEndpointRect[],
  margin: number,
  budget: SearchBudget
): SearchResult {
  const giveUp: SearchResult = { points: null, widen: false }
  if (budget.pops <= 0) return giveUp
  searchStats.calls++
  const c = MIN_CLEARANCE
  const ends = [source, target]
  const all = [...obstacles, ...ends]
  const extent = (bs: readonly EdgeEndpointRect[]) => ({
    x1: Math.min(...bs.map(b => b.x - b.width / 2)), x2: Math.max(...bs.map(b => b.x + b.width / 2)),
    y1: Math.min(...bs.map(b => b.y - b.height / 2)), y2: Math.max(...bs.map(b => b.y + b.height / 2)),
  })
  const inner = extent(ends)
  const outer = extent(all)
  const pad = OBSTACLE_PADDING + c
  const win = {
    x1: Math.max(inner.x1 - margin, outer.x1 - pad), x2: Math.min(inner.x2 + margin, outer.x2 + pad),
    y1: Math.max(inner.y1 - margin, outer.y1 - pad), y2: Math.min(inner.y2 + margin, outer.y2 + pad),
  }
  const boxes = all.filter(b => b.x + b.width / 2 + c > win.x1 && b.x - b.width / 2 - c < win.x2 && b.y + b.height / 2 + c > win.y1 && b.y - b.height / 2 - c < win.y2)

  // Stubs: MIN_CLEARANCE out from each side's middle, and from the top and bottom sides at every
  // lane inside their span (MIN_STUB clear of the corners), so a route can drop straight through
  // a gap beside its box instead of jogging over to it; with the direction (0 +x, 1 -x, 2 +y,
  // 3 -y) a route leaves in, and a cost that makes an off-centre port lose a tie.
  type Stub = { x: number; y: number; dir: number; port: Point; cost: number }
  const centreStubs = (r: EdgeEndpointRect): Stub[] => [
    { x: r.x + r.width / 2 + c, y: r.y, dir: 0, port: portOn(r, 'right'), cost: 0 },
    { x: r.x - r.width / 2 - c, y: r.y, dir: 1, port: portOn(r, 'left'), cost: 0 },
    { x: r.x, y: r.y + r.height / 2 + c, dir: 2, port: portOn(r, 'bottom'), cost: 0 },
    { x: r.x, y: r.y - r.height / 2 - c, dir: 3, port: portOn(r, 'top'), cost: 0 },
  ]
  const centres = [...centreStubs(source), ...centreStubs(target)]
  const xs = searchCoordinates('x', boxes, centres.map(s => s.x), win.x1, win.x2)
  const ys = searchCoordinates('y', boxes, centres.map(s => s.y), win.y1, win.y2)
  const nx = xs.length
  const ny = ys.length
  if (nx * ny > SEARCH_MAX_POINTS) return giveUp
  const grid = boxGrid(boxes)
  // A stub strictly inside a box grown by MIN_CLEARANCE has no clear step in any direction.
  const free = (s: Stub) => {
    let blocked = false
    grid.visit(s.x - c, s.y - c, s.x + c, s.y + c, b =>
      (blocked = Math.abs(s.x - b.x) < b.width / 2 + c && Math.abs(s.y - b.y) < b.height / 2 + c))
    return !blocked
  }
  const stubs = (r: EdgeEndpointRect): Stub[] => {
    const out = centreStubs(r)
    for (const x of xs) {
      if (x === r.x || x <= r.x - r.width / 2 + MIN_STUB || x >= r.x + r.width / 2 - MIN_STUB) continue
      const cost = OFF_CENTRE_PORT_COST
      out.push({ x, y: r.y + r.height / 2 + c, dir: 2, port: { x, y: r.y + r.height / 2 }, cost })
      out.push({ x, y: r.y - r.height / 2 - c, dir: 3, port: { x, y: r.y - r.height / 2 }, cost })
    }
    return out.filter(free)
  }
  const from = stubs(source)
  const to = stubs(target)
  // A box hemmed in by its neighbours: no route, and no point searching the whole window for one
  // (196 boxes, 10 routes into one hemmed target: 5.9 s before this check).
  if (from.length === 0 || to.length === 0) return giveUp
  const index = (vs: number[], v: number) => vs.indexOf(v)

  // Search state lives in typed arrays over the grid with zero meaning not reached yet, never
  // filled up front: a large zeroed buffer is typically committed page by page as it is written,
  // so a search pays for the states it reaches, not the whole grid (the first version filled
  // 20 MB for a 400,000-point grid on every call).
  // The step from grid point i in +x (axis 0) / +y (axis 1): 0 unknown, -1 blocked, else 1 + its near-box cost.
  const steps = new Float32Array(nx * ny * 2)
  const stepCost = (ix: number, iy: number, axis: 0 | 1): number => {
    const k = (iy * nx + ix) * 2 + axis
    const known = steps[k]
    if (known !== 0) return known < 0 ? -1 : known - 1
    const a = { x: xs[ix], y: ys[iy] }
    const b = axis === 0 ? { x: xs[ix + 1], y: ys[iy] } : { x: xs[ix], y: ys[iy + 1] }
    const p = OBSTACLE_PADDING
    let cost = 0
    grid.visit(Math.min(a.x, b.x) - p, Math.min(a.y, b.y) - p, Math.max(a.x, b.x) + p, Math.max(a.y, b.y) + p, box => {
      if (segmentHitsBox(a, b, box, c)) {
        cost = -1
        return true
      }
      if (!segmentHitsBox(a, b, box, p)) return false
      // Length of the step inside the box grown by OBSTACLE_PADDING.
      const near = axis === 0
        ? Math.min(b.x, box.x + box.width / 2 + p) - Math.max(a.x, box.x - box.width / 2 - p)
        : Math.min(b.y, box.y + box.height / 2 + p) - Math.max(a.y, box.y - box.height / 2 - p)
      cost += NEAR_BOX_STEP_COST * near
      return false
    })
    steps[k] = cost < 0 ? -1 : cost + 1
    return cost
  }
  const DX = [1, -1, 0, 0]
  const DY = [0, 0, 1, -1]
  // State = grid point * 4 + the direction a route is moving in there. g: cost so far (every
  // reached state's is at least MIN_CLEARANCE, so 0 is free to mean not reached); parent: 1 + the
  // state it was reached from (0: a start).
  const g = new Float64Array(nx * ny * 4)
  const parent = new Int32Array(nx * ny * 4)
  // Per grid point: 1 + the direction a route must be moving to arrive there (0: not a target stub), and that stub's cost.
  const goalDir = new Int8Array(nx * ny)
  const goalCost = new Float64Array(nx * ny)
  for (const s of to) {
    const cell = index(ys, s.y) * nx + index(xs, s.x)
    goalDir[cell] = (s.dir ^ 1) + 1
    goalCost[cell] = s.cost
  }
  // Every target stub lies on the target box grown by MIN_CLEARANCE: the distance to that box
  // never overestimates.
  const hw = target.width / 2 + c
  const hh = target.height / 2 + c
  // A point outside the box's span on both axes is at least one bend away as well.
  const h = (ix: number, iy: number) => {
    const ox = Math.max(0, Math.abs(xs[ix] - target.x) - hw)
    const oy = Math.max(0, Math.abs(ys[iy] - target.y) - hh)
    return ox + oy + (ox > 0 && oy > 0 ? BEND_COST : 0)
  }

  // Binary min-heap of [f, state].
  const heapF: number[] = []
  const heapS: number[] = []
  const push = (f: number, s: number) => {
    let i = heapF.length
    heapF.push(f)
    heapS.push(s)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (heapF[p] <= f) break
      heapF[i] = heapF[p]; heapS[i] = heapS[p]; i = p
    }
    heapF[i] = f; heapS[i] = s
  }
  const pop = (): number => {
    const top = heapS[0]
    const f = heapF.pop()!
    const s = heapS.pop()!
    if (heapF.length > 0) {
      let i = 0
      for (;;) {
        const l = 2 * i + 1
        if (l >= heapF.length) break
        const m = l + 1 < heapF.length && heapF[l + 1] < heapF[l] ? l + 1 : l
        if (heapF[m] >= f) break
        heapF[i] = heapF[m]; heapS[i] = heapS[m]; i = m
      }
      heapF[i] = f; heapS[i] = s
    }
    return top
  }
  const relax = (next: number, cost: number, f: number, from: number) => {
    if (g[next] !== 0 && cost >= g[next]) return
    g[next] = cost
    parent[next] = from + 1
    push(f, next)
  }

  for (const s of from) {
    const ix = index(xs, s.x)
    const iy = index(ys, s.y)
    if (ix < 0 || iy < 0) continue
    relax((iy * nx + ix) * 4 + s.dir, c + s.cost, c + s.cost + H_TIE * h(ix, iy), -1)
  }
  let goal = -1
  const maxPops = Math.min(SEARCH_MAX_POPS, budget.pops)
  let pops = 0
  for (; heapF.length > 0; pops++) {
    if (pops >= maxPops) {
      budget.pops -= pops
      return giveUp
    }
    const f = heapF[0]
    const st = pop()
    const dir = st & 3
    const cell = st >> 2
    const ix = cell % nx
    const iy = (cell - ix) / nx
    const gs = g[st]
    // A stale entry: the state was reached more cheaply after this was pushed (and expanded then).
    if (f > gs + H_TIE * h(ix, iy) + 1e-6) continue
    if (goalDir[cell] === dir + 1) { goal = st; break }
    // Straight on, or turn (never back the way the route came) and step: a turn is taken with
    // the step after it, so no state for "turned here" goes through the heap — except at a
    // target stub, where turning into the stub's direction arrives.
    for (let k = 0; k < 3; k++) {
      const nd = k === 0 ? dir : (dir < 2 ? 2 : 0) + k - 1
      const base = k === 0 ? gs : gs + BEND_COST
      if (k > 0 && goalDir[cell] === nd + 1) relax(cell * 4 + nd, base + goalCost[cell], base + goalCost[cell], st)
      const jx = ix + DX[nd]
      const jy = iy + DY[nd]
      if (jx < 0 || jx >= nx || jy < 0 || jy >= ny) continue
      const near = nd < 2 ? stepCost(Math.min(ix, jx), iy, 0) : stepCost(ix, Math.min(iy, jy), 1)
      if (near < 0) continue
      const jc = jy * nx + jx
      const cost = base + Math.abs(xs[jx] - xs[ix]) + Math.abs(ys[jy] - ys[iy]) + near + (goalDir[jc] === nd + 1 ? goalCost[jc] : 0)
      relax(jc * 4 + nd, cost, cost + H_TIE * h(jx, jy), st)
    }
  }
  budget.pops -= pops
  if (goal < 0) return { points: null, widen: true }

  const cells: Point[] = []
  for (let st = goal; st >= 0; st = parent[st] - 1) {
    const cell = st >> 2
    const ix = cell % nx
    cells.push({ x: xs[ix], y: ys[(cell - ix) / nx] })
  }
  cells.reverse()
  const start = from.find(s => s.x === cells[0].x && s.y === cells[0].y)!
  const end = to.find(s => s.x === cells[cells.length - 1].x && s.y === cells[cells.length - 1].y)!
  return { points: simplifyPath([start.port, ...cells, end.port]), widen: false }
}

function pointsToPathString(points: Point[]): string {
  if (points.length === 0) return ''
  const parts = [
    `M ${Math.round(points[0].x)} ${Math.round(points[0].y)}`,
    ...points.slice(1).map(p => `L ${Math.round(p.x)} ${Math.round(p.y)}`),
  ]
  return parts.join(' ')
}
