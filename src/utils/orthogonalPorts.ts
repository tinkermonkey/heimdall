import type { Point } from './graph'

/**
 * One port rule per node side (heimdall #550; Austin, reviewing #546: the edges entering and
 * leaving one side of a node should read as "a cohesive set of connection points from a specific
 * set of rules governing the set of edges leading into or out of the edge of a node").
 *
 * The router picks each end's port on its own, from its port lines, so a side can show a packed
 * bus band beside loosely spaced ends, or ends bunched off to one corner with a gap between them.
 * `sidePorts()` lays out every end on a side, inbound and outbound together, by one rule:
 *
 * 1. **One spacing scale.** Neighbouring ends sit `SIDE_PORT_PITCH` (16 px, the lattice's lane
 *    pitch) apart, or `SIDE_PORT_MIN_PITCH` (8 px, vision item 8's minimum) only when the set does
 *    not fit on the side at 16: the same shape as the #546 band rule (3 px, 2 px under pressure).
 * 2. **An order that avoids crossings near the side.** Ends are ordered by where their routes turn
 *    off: of two routes leaving a side, the one that turns first sits on the side it turns to.
 * 3. **The band rules for a bus.** The ends of one declared group on a side (a #546 band of leads)
 *    are one unit of the set and keep their own packing.
 * 4. **Centred**, unless a straight edge (one segment, port to port) already fixes an end, which
 *    the set is then placed around. Sides are laid out busiest first, so a straight edge a busier
 *    side has placed is fixed at its other end.
 *
 * An end moves by sliding its route's first segment along the side, so no route gains a bend. A
 * placement is refused when it would add a crossing, bring a route nearer a node, overlap or run
 * closer alongside another edge, shorten a segment past 8 px, slide a straight edge's far end
 * nearer the other ends on its side than 16 px (or the gap it had), or put an end in line with an
 * end on the opposite side of its node (two edges that read as one line drawn through the node). The set is then tried off
 * centre, 4 px at a time, nearest first; a side with no acceptable placement keeps its ends as routed.
 */

/** Distance between neighbouring ends on a node side: the lattice's lane pitch. */
export const SIDE_PORT_PITCH = 16
/** The pitch on a side too short to hold its ends 16 px apart: vision item 8's minimum port spacing. */
export const SIDE_PORT_MIN_PITCH = 8

/** The spacing of the port lines on a node's vertical sides: half the lane spacing, at least `SIDE_PORT_MIN_PITCH`. */
export function portLineStep(laneSpacing: number): number {
  return Math.max(SIDE_PORT_MIN_PITCH, Math.round(laneSpacing / 2))
}
/** How far an end stays from its side's corners (as the routers' port lines). */
const CORNER_MARGIN = 3
/** How far apart the off-centre placements are tried when the centred one is refused. */
const SHIFT_STEP = 4

export interface SidePortBox { x: number; y: number; hw: number; hh: number }

export interface SidePortOptions {
  /** Clearance routes keep from nodes other than their own ends (the router's, default 10). */
  clearance?: number
}

interface End {
  edge: number
  /** True when the end is the route's first point (the source end). */
  start: boolean
  box: number
  /** 0 right, 1 bottom, 2 left, 3 top (the router's order). */
  side: number
  /** The end's coordinate along its side: y on a left or right side, x on a top or bottom one. */
  along: number
  unit: number
}

const EPS = 1e-6

function sideOf(p: Point, b: SidePortBox): number {
  if (Math.abs(p.x - (b.x + b.hw)) < 0.5 && Math.abs(p.y - b.y) <= b.hh + 0.5) return 0
  if (Math.abs(p.y - (b.y + b.hh)) < 0.5 && Math.abs(p.x - b.x) <= b.hw + 0.5) return 1
  if (Math.abs(p.x - (b.x - b.hw)) < 0.5 && Math.abs(p.y - b.y) <= b.hh + 0.5) return 2
  if (Math.abs(p.y - (b.y - b.hh)) < 0.5 && Math.abs(p.x - b.x) <= b.hw + 0.5) return 3
  return -1
}

const NORMAL = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }]

/** A route read from one of its ends outward. */
function oriented(route: readonly Point[], start: boolean): Point[] {
  return start ? [...route] : [...route].reverse()
}

/**
 * Where a route read from its port first turns: the depth (length of its first run) and the turn,
 * as the sign along the side's axis it turns toward (0: it never turns, a straight edge).
 */
function firstTurn(pts: readonly Point[], side: number): { depth: number; toward: number } {
  const n = NORMAL[side]
  const horizontalSide = side === 1 || side === 3
  let depth = 0
  for (let k = 1; k < pts.length; k++) {
    const dx = pts[k].x - pts[k - 1].x, dy = pts[k].y - pts[k - 1].y
    const outward = dx * n.x + dy * n.y
    if (Math.abs(outward) > EPS && Math.abs(horizontalSide ? dx : dy) < EPS) { depth += Math.abs(outward); continue }
    const t = horizontalSide ? dx : dy
    return { depth, toward: Math.sign(t) }
  }
  return { depth: Infinity, toward: 0 }
}

/**
 * Lays out every node side's edge ends by the side port rule (see the file header). `routes` are
 * drawn source to target and end on their boxes' sides; `groups` are orthogonalLayout's bus groups
 * (the ends of one group on a side are one unit). Returns new routes; routes on sides the rule
 * leaves alone are returned as given (copied).
 */
export function sidePorts(
  routes: readonly (readonly Point[])[],
  edgeEnds: ReadonlyArray<[number, number] | null>,
  boxes: readonly SidePortBox[],
  groups: ReadonlyArray<number | undefined>,
  options: SidePortOptions = {},
): Point[][] {
  const clearance = options.clearance ?? 10
  const out: Point[][] = routes.map(r => r.map(p => ({ x: p.x, y: p.y })))
  // Every end on a box side, keyed by box and side.
  const bySide = new Map<number, End[]>()
  const endsOfEdge = new Map<number, End[]>()
  edgeEnds.forEach((e, i) => {
    const r = out[i]
    if (!e || r.length < 2) return
    for (const start of [true, false]) {
      const box = start ? e[0] : e[1]
      const p = start ? r[0] : r[r.length - 1]
      const q = start ? r[1] : r[r.length - 2]
      const side = sideOf(p, boxes[box])
      if (side < 0) continue
      // The route must leave along the side's outward normal.
      const n = NORMAL[side]
      if ((q.x - p.x) * n.x + (q.y - p.y) * n.y <= EPS) continue
      const along = side === 1 || side === 3 ? p.x : p.y
      const key = box * 4 + side
      const list = bySide.get(key) ?? bySide.set(key, []).get(key)!
      const end: End = { edge: i, start, box, side, along, unit: -1 }
      list.push(end)
      const mine = endsOfEdge.get(i) ?? endsOfEdge.set(i, []).get(i)!
      mine.push(end)
    }
  })
  // Sides with the most ends first; then box and side order.
  const keys = [...bySide.keys()].sort((a, b) => bySide.get(b)!.length - bySide.get(a)!.length || a - b)
  // Straight edges an earlier side has placed: their ends here are fixed.
  const fixedEdge = new Set<number>()
  // Where an end sits along its side now (an earlier side may have slid a straight edge it shares).
  const alongNow = (routes: readonly (readonly Point[])[], e: End) => {
    const r = routes[e.edge], p = e.start ? r[0] : r[r.length - 1]
    return e.side === 1 || e.side === 3 ? p.x : p.y
  }
  for (const key of keys) {
    const ends = bySide.get(key)!
    const box = Math.floor(key / 4), side = key % 4
    const b = boxes[box]
    const half = (side === 1 || side === 3 ? b.hw : b.hh) - CORNER_MARGIN
    const centre = side === 1 || side === 3 ? b.x : b.y
    for (const e of ends) e.along = alongNow(out, e)
    // Units: the ends of one group form one unit (a band keeps its packing); every other end is its own.
    interface Unit { ends: End[]; lo: number; hi: number; fixed: boolean }
    const units: Unit[] = []
    const byGroup = new Map<number, Unit>()
    for (const e of [...ends].sort((a, c) => a.along - c.along || a.edge - c.edge)) {
      const g = groups[e.edge]
      let u = g !== undefined ? byGroup.get(g) : undefined
      if (!u) { u = { ends: [], lo: e.along, hi: e.along, fixed: false }; units.push(u); if (g !== undefined) byGroup.set(g, u) }
      u.ends.push(e); u.lo = Math.min(u.lo, e.along); u.hi = Math.max(u.hi, e.along)
      if (fixedEdge.has(e.edge)) u.fixed = true
    }
    // Order: of two ends, the one whose route turns off first sits on the side it turns to.
    const turnOf = new Map<End, { depth: number; toward: number }>()
    for (const e of ends) turnOf.set(e, firstTurn(oriented(out[e.edge], e.start), side))
    const cmpEnds = (a: End, c: End): number => {
      const ta = turnOf.get(a)!, tc = turnOf.get(c)!
      if (ta.depth + EPS < tc.depth) return ta.toward
      if (tc.depth + EPS < ta.depth) return -tc.toward
      // Same depth: the one turning toward the low end of the side sits lower.
      return Math.sign(ta.toward - tc.toward)
    }
    const cmpUnits = (u: Unit, v: Unit): number => {
      let s = 0
      for (const a of u.ends) for (const c of v.ends) s += cmpEnds(a, c)
      return Math.sign(s) || u.lo - v.lo
    }
    // Insertion sort, stable on the routed order where the comparison has no preference.
    const order: Unit[] = []
    for (const u of units) {
      let k = order.length
      while (k > 0 && cmpUnits(u, order[k - 1]) < 0) k--
      order.splice(k, 0, u)
    }
    // One pitch for the side: 16 px, or 8 px when the set cannot fit at 16.
    const width = order.map(u => u.hi - u.lo)
    const spanAt = (pitch: number) => width.reduce((s, w) => s + w, 0) + pitch * (order.length - 1)
    const pitch = spanAt(SIDE_PORT_PITCH) <= 2 * half + EPS ? SIDE_PORT_PITCH : SIDE_PORT_MIN_PITCH
    const span = spanAt(pitch)
    if (span > 2 * half + EPS) continue
    const rel: number[] = [] // each unit's low end, relative to the set's low end
    let acc = 0
    for (const w of width) { rel.push(acc); acc += w + pitch }
    // The set's low end: centred (shifted by `shift`), or placed around a fixed unit.
    const fixed = order.map((u, k) => (u.fixed ? k : -1)).filter(k => k >= 0)
    const lowEnd = (shift: number): number | null => {
      let lo = centre - span / 2 + shift
      if (fixed.length) {
        lo = order[fixed[0]].lo - rel[fixed[0]]
        if (fixed.some(k => Math.abs(lo + rel[k] - order[k].lo) > 0.5)) return null
      }
      return lo < centre - half - EPS || lo + span > centre + half + EPS ? null : lo
    }
    // Centred first; if the guard refuses, the same set shifted off centre, nearest first (a fixed
    // unit pins the set, so it has one placement).
    const shifts = [0]
    if (!fixed.length) for (let d = SHIFT_STEP; d <= 2 * half; d += SHIFT_STEP) shifts.push(-d, d)
    for (const shift of shifts) {
      const lo = lowEnd(shift)
      if (lo === null) continue
      // Whole pixels, as edge paths are drawn (pointsToPathString), so the set draws evenly.
      const delta = order.map((u, k) => Math.round(lo + rel[k]) - u.lo)
      if (delta.every(d => Math.abs(d) < EPS)) break
      const moved = trySlides(out, order, delta, side, edgeEnds, boxes, groups, bySide)
      if (!moved || !acceptable(out, moved.trial, moved.edges, edgeEnds, boxes, groups, clearance)) continue
      if (inLine(moved.trial, moved.edges, endsOfEdge, bySide) > inLine(out, moved.edges, endsOfEdge, bySide)) continue
      for (const i of moved.edges) out[i] = moved.trial[i]
      break
    }
    // Straight edges on this side are fixed for the side at their other end.
    for (const e of ends) if (out[e.edge].length === 2) fixedEdge.add(e.edge)
  }
  return out
}

/** The route with its end on `side` slid `d` along the side: its first run moves, nothing else bends. */
function slide(route: readonly Point[], start: boolean, side: number, d: number): Point[] | null {
  const pts = oriented(route, start).map(p => ({ x: p.x, y: p.y }))
  const horizontalSide = side === 1 || side === 3
  const along = (p: Point) => (horizontalSide ? p.x : p.y)
  // The first run: the port and every point up to the first turn along the side (a straight edge: all of it).
  let k = 0
  while (k < pts.length - 1 && Math.abs(along(pts[k + 1]) - along(pts[k])) < EPS) k++
  if (k < pts.length - 1) {
    // The segment after the run runs along the side: it must keep its direction and its 8 px.
    const was = along(pts[k + 1]) - along(pts[k])
    const now = was - d
    if (Math.sign(now) !== Math.sign(was) || Math.abs(now) < Math.min(8, Math.abs(was)) - EPS) return null
  }
  for (let m = 0; m <= k; m++) { if (horizontalSide) pts[m].x += d; else pts[m].y += d }
  return start ? pts : pts.reverse()
}

/**
 * Slides every end of each unit `delta[k]` along `side`. Null when a slide is refused: a run's next
 * segment would turn round or shrink, or a straight edge's far end would leave its side or come
 * nearer that side's other ends than min(16 px, the gap it had).
 */
function trySlides(
  out: readonly Point[][],
  order: readonly { ends: End[] }[],
  delta: readonly number[],
  side: number,
  edgeEnds: ReadonlyArray<[number, number] | null>,
  boxes: readonly SidePortBox[],
  groups: ReadonlyArray<number | undefined>,
  bySide: ReadonlyMap<number, End[]>,
): { trial: Point[][]; edges: number[] } | null {
  const trial = out.map(r => r)
  const edges: number[] = []
  const straight: End[] = []
  const horizontalSide = side === 1 || side === 3
  for (let k = 0; k < order.length; k++) {
    if (Math.abs(delta[k]) < EPS) continue
    for (const e of order[k].ends) {
      const r = slide(trial[e.edge], e.start, side, delta[k])
      if (!r) return null
      if (r.length === 2) {
        // A straight edge moves its other end too: it stays on its own side, off the corners.
        const fb = boxes[edgeEnds[e.edge]![e.start ? 1 : 0]], q = e.start ? r[1] : r[0]
        if (horizontalSide ? Math.abs(q.x - fb.x) > fb.hw - CORNER_MARGIN + EPS : Math.abs(q.y - fb.y) > fb.hh - CORNER_MARGIN + EPS) return null
        straight.push(e)
      }
      trial[e.edge] = r
      edges.push(e.edge)
    }
  }
  // ...and keeps its distance from the other ends there, measured once every end of this side has
  // moved (two straight edges between the same pair of sides move together).
  const at = (route: readonly Point[], start: boolean) => { const p = start ? route[0] : route[route.length - 1]; return horizontalSide ? p.x : p.y }
  for (const e of straight) {
    const far = edgeEnds[e.edge]![e.start ? 1 : 0]
    const others = (bySide.get(far * 4 + ((side + 2) % 4)) ?? []).filter(o => o.edge !== e.edge && !(groups[o.edge] !== undefined && groups[o.edge] === groups[e.edge]))
    const gap = (routes: readonly (readonly Point[])[]) => Math.min(Infinity, ...others.map(o => Math.abs(at(routes[o.edge], o.start) - at(routes[e.edge], !e.start))))
    if (gap(trial) < Math.min(SIDE_PORT_PITCH, gap(out)) - 0.5) return null
  }
  return { trial, edges }
}

/**
 * Ends of `edges` that sit in line with an end on the opposite side of their node, closer than
 * `SIDE_PORT_MIN_PITCH` along it: two such edges read as one line drawn through the node.
 */
function inLine(
  routes: readonly (readonly Point[])[],
  edges: readonly number[],
  endsOfEdge: ReadonlyMap<number, End[]>,
  bySide: ReadonlyMap<number, End[]>,
): number {
  const at = (e: End) => { const r = routes[e.edge], p = e.start ? r[0] : r[r.length - 1]; return e.side === 1 || e.side === 3 ? p.x : p.y }
  let n = 0
  for (const i of edges) {
    for (const e of endsOfEdge.get(i) ?? []) {
      const opposite = bySide.get(e.box * 4 + ((e.side + 2) % 4)) ?? []
      if (opposite.some(o => o.edge !== e.edge && Math.abs(at(o) - at(e)) < SIDE_PORT_MIN_PITCH - EPS)) n++
    }
  }
  return n
}

interface Seg { a: Point; b: Point; h: boolean; lo: number; hi: number; at: number }

function segsOf(r: readonly Point[]): Seg[] {
  const out: Seg[] = []
  for (let k = 1; k < r.length; k++) {
    const a = r[k - 1], b = r[k]
    const h = Math.abs(a.y - b.y) < EPS
    if (Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS) continue
    out.push({ a, b, h, lo: h ? Math.min(a.x, b.x) : Math.min(a.y, b.y), hi: h ? Math.max(a.x, b.x) : Math.max(a.y, b.y), at: h ? a.y : a.x })
  }
  return out
}

/** Counts, for the routes in `which`, what the rule must not make worse. */
function faults(routes: readonly (readonly Point[])[], which: number[], edgeEnds: ReadonlyArray<[number, number] | null>, boxes: readonly SidePortBox[], groups: ReadonlyArray<number | undefined>, clearance: number): { crossings: number; near: number; close: number; overlap: number } {
  const set = new Set(which)
  const segs = routes.map(segsOf)
  let crossings = 0, near = 0, close = 0, overlap = 0
  for (const i of which) {
    const e = edgeEnds[i]!
    for (const s of segs[i]) {
      // Nearness to nodes other than its own ends (the router's clearance box, grazing allowed).
      for (let j = 0; j < boxes.length; j++) {
        if (j === e[0] || j === e[1]) continue
        const b = boxes[j]
        const minX = Math.min(s.a.x, s.b.x), maxX = Math.max(s.a.x, s.b.x), minY = Math.min(s.a.y, s.b.y), maxY = Math.max(s.a.y, s.b.y)
        if (minX < b.x + b.hw + clearance - EPS && maxX > b.x - b.hw - clearance + EPS && minY < b.y + b.hh + clearance - EPS && maxY > b.y - b.hh - clearance + EPS) near++
      }
      for (let j = 0; j < routes.length; j++) {
        if (j === i || (set.has(j) && j < i)) continue
        const same = groups[i] !== undefined && groups[i] === groups[j]
        for (const t of segs[j]) {
          if (s.h !== t.h) {
            const [h, v] = s.h ? [s, t] : [t, s]
            if (v.at > h.lo + EPS && v.at < h.hi - EPS && h.at > v.lo + EPS && h.at < v.hi - EPS) crossings++
            continue
          }
          if (same) continue
          const ext = Math.min(s.hi, t.hi) - Math.max(s.lo, t.lo)
          if (ext <= 0.5) continue
          const gap = Math.abs(s.at - t.at)
          if (gap < 0.5) overlap++
          else if (gap < SIDE_PORT_MIN_PITCH - EPS) close++
        }
      }
    }
  }
  return { crossings, near, close, overlap }
}

function acceptable(before: readonly Point[][], after: readonly Point[][], moved: number[], edgeEnds: ReadonlyArray<[number, number] | null>, boxes: readonly SidePortBox[], groups: ReadonlyArray<number | undefined>, clearance: number): boolean {
  const f0 = faults(before, moved, edgeEnds, boxes, groups, clearance)
  const f1 = faults(after, moved, edgeEnds, boxes, groups, clearance)
  return f1.crossings <= f0.crossings && f1.near <= f0.near && f1.close <= f0.close && f1.overlap <= f0.overlap
}
