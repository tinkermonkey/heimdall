import type { Point } from './graph'

/**
 * Declared bus groups for hubs (heimdall #443).
 *
 * A node side offers only so many ports that stay legible: past a handful of arrowheads a few
 * pixels apart, a hub's edges read as one smear (the judge's critical on motivation-cross-layer's
 * "DR CLI Server Integration", five arrowheads 12-14 px apart). The drawing that fits what a
 * reader can follow is one trunk into the hub with the edges joining it, which vision item 5
 * already allows: overlap is permitted inside one declared bus group. A group is the edges that
 * meet one hub on one side in one direction; every member ends at the hub's single port and the
 * layout reports the membership in `groups`, so a check can exempt the overlap and nothing else.
 *
 * Declared from a drawing, not from the graph: the sides a router actually used say which hubs
 * crowd, so a drawing no side of which has more than `BUS_PORT_LIMIT` ends of one direction is
 * left exactly as routed.
 */

/** Most edge ends of one direction a node side keeps as separate ports before they share a trunk. */
export const BUS_PORT_LIMIT = 4

export interface HubBusBox { x: number; y: number; hw: number; hh: number }

export interface HubBuses {
  /** Group id per edge index (existing groups kept), undefined for an edge in none. */
  groups: Array<number | undefined>
  /** Group id -> the hub node index whose port the members share. */
  hubOf: Map<number, number>
}

// Side of a box a point on its boundary lies on: 0 right, 1 bottom, 2 left, 3 top (the router's order).
function sideOf(p: Point, b: HubBusBox): number {
  const dRight = Math.abs(p.x - (b.x + b.hw)), dLeft = Math.abs(p.x - (b.x - b.hw))
  const dBottom = Math.abs(p.y - (b.y + b.hh)), dTop = Math.abs(p.y - (b.y - b.hh))
  const m = Math.min(dRight, dLeft, dBottom, dTop)
  return m === dRight ? 0 : m === dBottom ? 1 : m === dLeft ? 2 : 3
}

/**
 * The hub buses a drawing needs: every (node, side, direction) with more than `limit` edge ends
 * crowds, and its ends become buses. An edge that qualifies at both its ends joins the larger
 * group (ties: lower node index, side, then incoming before outgoing) and counts once. Edges
 * already in a group (the tree buses of `busTreeEdges`) keep it. Returns null when no side crowds.
 *
 * Port slots are reserved across edge classes (#554): with `classOf` (a slot class per edge: tree,
 * fan, route ...) a crowded side gets one bus per class, never one bus across classes, so a tree
 * edge, a fan edge and a route never end on one shared port. A class with a single end on the side
 * keeps its own port. Without `classOf` every edge is one class, as before.
 */
export function declareHubBuses(
  routes: readonly Point[][],
  edgeEnds: ReadonlyArray<[number, number] | null>,
  boxes: readonly HubBusBox[],
  existing: ReadonlyArray<number | undefined>,
  limit: number | ((node: number) => number) = BUS_PORT_LIMIT,
  classOf?: ReadonlyArray<number>,
): HubBuses | null {
  const limitOf = typeof limit === 'number' ? () => limit : limit
  // key = ((node * 4 + side) * 2 + role); role 0 = the edge ends here (target), 1 = starts here (source).
  const ends = new Map<number, number[]>()
  edgeEnds.forEach((e, i) => {
    const pts = routes[i]
    if (!e || !pts || pts.length < 2 || existing[i] !== undefined) return
    const [s, t] = e
    const sk = ((s * 4 + sideOf(pts[0], boxes[s])) * 2) + 1
    const tk = ((t * 4 + sideOf(pts[pts.length - 1], boxes[t])) * 2)
    for (const k of [sk, tk]) { const l = ends.get(k); if (l) l.push(i); else ends.set(k, [i]) }
  })
  const candidates = [...ends.entries()].filter(([k, l]) => l.length > limitOf(Math.floor(k / 8)))
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
  if (!candidates.length) return null
  const groups = [...existing]
  const hubOf = new Map<number, number>()
  let next = 0
  for (const g of existing) if (g !== undefined && g >= next) next = g + 1
  for (const [key, list] of candidates) {
    const members = list.filter(i => groups[i] === undefined)
    if (members.length <= limitOf(Math.floor(key / 8))) continue
    // One bus per edge class (ascending), so no port is shared across classes.
    const byClass = new Map<number, number[]>()
    for (const i of members) { const c = classOf?.[i] ?? 0; (byClass.get(c) ?? byClass.set(c, []).get(c)!).push(i) }
    for (const c of [...byClass.keys()].sort((a, b) => a - b)) {
      const of = byClass.get(c)!
      if (of.length < 2) continue
      for (const i of of) groups[i] = next
      hubOf.set(next, Math.floor(key / 8))
      next++
    }
  }
  return hubOf.size ? { groups, hubOf } : null
}

/**
 * Each bus member's own branch, for its label (heimdall #398; Austin, 2026-12-10: labels go on
 * the branches only, the shared trunk carries none). A member's branch is its route from its far
 * end (the end away from the shared port) up to the first point where it runs along another
 * member of its group; past that point the run is shared and a label there would read as the
 * trunk's. Members that also share their far end (two edges between the same pair) run as one
 * branch and do not cut each other. `tolerance` is how far apart two parallel runs may lie and
 * still be one shared run: wide enough for a bus drawn as side-by-side leads (busLeads, #546),
 * which a collapsed trunk (leads 0 px apart) also meets. Returns, per edge index, the branch points from the far end
 * (undefined for an edge in no group, or a group of one). A branch of fewer than two points means
 * the member has no run of its own.
 *
 * `ends` (each edge's source and target ids, index-aligned with `routes`) names the shared end
 * outright: the node every member of a group has (a hub bus's hub, a tree bus's parent). Without
 * it the shared end is guessed as the end most siblings also end at, which fails for a member
 * that meets its hub alone on a side of its own, as the channel router's buses can (#563).
 */
export function busBranches(
  routes: readonly (readonly Point[])[],
  groups: ReadonlyArray<number | undefined>,
  tolerance: number = BUS_LEAD_TOLERANCE,
  ends?: ReadonlyArray<readonly [string, string] | null | undefined>,
): Array<Point[] | undefined> {
  const eps = 0.5
  const same = (a: Point, b: Point) => Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps
  const members = new Map<number, number[]>()
  groups.forEach((g, i) => { if (g !== undefined && (routes[i]?.length ?? 0) >= 2) (members.get(g) ?? members.set(g, []).get(g)!).push(i) })
  const out: Array<Point[] | undefined> = routes.map(() => undefined)
  for (const list of members.values()) {
    if (list.length < 2) continue
    // The node every member ends at, when exactly one is (members between one pair share both).
    let hub: string | undefined
    if (ends && list.every(i => ends[i])) {
      const common = [...new Set(ends[list[0]]!)].filter(id => list.every(i => ends[i]!.includes(id)))
      if (common.length === 1) hub = common[0]
    }
    for (const i of list) {
      const pts = routes[i]
      const first = pts[0], last = pts[pts.length - 1]
      const others = list.filter(j => j !== i).map(j => routes[j])
      // The shared end is the port; walk from the other end. Known from `ends`, else the end most
      // siblings also end at.
      const meets = (p: Point) => others.filter(o => same(o[0], p) || same(o[o.length - 1], p)).length
      const sharedFirst = hub !== undefined ? ends![i]![0] === hub : meets(first) > meets(last)
      const walk = sharedFirst ? [...pts].reverse() : [...pts]
      const far = walk[0]
      const cutters = others.filter(o => !same(o[0], far) && !same(o[o.length - 1], far))
      const branch: Point[] = [{ x: far.x, y: far.y }]
      let cut = false
      for (let k = 1; k < walk.length && !cut; k++) {
        const a = walk[k - 1], b = walk[k]
        const horizontal = Math.abs(a.y - b.y) < eps
        const lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y)
        const hi = horizontal ? Math.max(a.x, b.x) : Math.max(a.y, b.y)
        const forward = horizontal ? b.x >= a.x : b.y >= a.y
        let best = Infinity // distance from a to where the shared run begins
        for (const o of cutters) {
          for (let m = 1; m < o.length; m++) {
            const c = o[m - 1], d = o[m]
            if (horizontal ? (Math.abs(c.y - d.y) >= eps || Math.abs(c.y - a.y) >= tolerance) : (Math.abs(c.x - d.x) >= eps || Math.abs(c.x - a.x) >= tolerance)) continue
            const olo = Math.max(lo, horizontal ? Math.min(c.x, d.x) : Math.min(c.y, d.y))
            const ohi = Math.min(hi, horizontal ? Math.max(c.x, d.x) : Math.max(c.y, d.y))
            if (ohi - olo <= eps) continue
            best = Math.min(best, forward ? olo - (horizontal ? a.x : a.y) : (horizontal ? a.x : a.y) - ohi)
          }
        }
        if (best === Infinity) { branch.push({ x: b.x, y: b.y }); continue }
        cut = true
        if (best > eps) {
          const s = forward ? best : -best
          branch.push(horizontal ? { x: a.x + s, y: a.y } : { x: a.x, y: a.y + s })
        }
      }
      out[i] = branch
    }
  }
  return out
}

/**
 * Distance between neighbouring leads of a declared bus (heimdall #546): about one edge stroke
 * (1.25 px) of white between two strokes, so the leads read as one band of separate lines (Austin,
 * 2026-12-12, choosing prototype option D: "B with a separation of 1 line width between them").
 * Whole pixels, because edge paths are drawn at whole-pixel coordinates (pointsToPathString): a
 * 2.5 px gap rounded to alternating 2 and 3 px gaps and the band looked uneven.
 */
export const BUS_LEAD_GAP = 3
/**
 * The tightest a band may pack under spacing pressure before it stays one trunk: whole pixels, and
 * a strand of white between 1.25 px strokes. A band this tight usually crowds its side enough to
 * end in one shared arrowhead (busBandHeads).
 */
export const BUS_LEAD_MIN_GAP = 2
/** The tolerance busBranches needs to see a ribbon's neighbouring leads as one shared run. */
export const BUS_LEAD_TOLERANCE = BUS_LEAD_GAP + 0.5

type Dir = { x: number; y: number }
interface Seg { a: Point; b: Point; d: Dir; len: number; at: number }

function segmentsOf(pts: readonly Point[]): Seg[] {
  const out: Seg[] = []
  let at = 0
  for (let k = 1; k < pts.length; k++) {
    const a = pts[k - 1], b = pts[k]
    const len = Math.abs(b.x - a.x) + Math.abs(b.y - a.y)
    if (len < 1e-9) continue
    out.push({ a, b, d: { x: Math.sign(b.x - a.x), y: Math.sign(b.y - a.y) }, len, at })
    at += len
  }
  return out
}

/** Shared prefix of two routes from one point: its length and each route's turn where they part (-1 left, 0 straight, 1 right). */
function sharedPrefix(a: Seg[], b: Seg[]): { len: number; ta: number; tb: number; identical: boolean } {
  let ia = 0, ib = 0, ra = a[0]?.len ?? 0, rb = b[0]?.len ?? 0, len = 0
  let last: Dir | null = null
  while (ia < a.length && ib < b.length) {
    const da = a[ia].d, db = b[ib].d
    if (da.x !== db.x || da.y !== db.y) break
    const step = Math.min(ra, rb)
    len += step; ra -= step; rb -= step; last = da
    if (ra < 1e-6) { ia++; ra = a[ia]?.len ?? 0 }
    if (rb < 1e-6) { ib++; rb = b[ib]?.len ?? 0 }
  }
  if (ia >= a.length || ib >= b.length) return { len, ta: 0, tb: 0, identical: ia >= a.length && ib >= b.length }
  // Screen coordinates (y down): cross(d0, d) < 0 is a left turn.
  const turn = (d: Dir) => (last ? Math.sign(last.x * d.y - last.y * d.x) : 0)
  return { len, ta: turn(a[ia].d), tb: turn(b[ib].d), identical: false }
}

export interface BusLeadBox { x: number; y: number; hw: number; hh: number }

/**
 * Draws each declared hub bus as side-by-side leads (heimdall #546; Austin, reviewing #443: a bus
 * as "a collection of side by side leads rather than a fully collapse"; prototype option D). The
 * router draws a bus as one trunk its members share from the hub's port; here every member gets
 * its own lane, `gap` apart, from the hub's side to where it peels off, so the bus reads as a band
 * of leads, each ending on the hub with its own arrowhead. Lanes are ordered by where members
 * leave the shared route (a member that turns off to the left runs on the left, the earliest
 * leaver outermost), so no two leads of a bus cross. On each run one lane, the spine, stays on the
 * routed line: the member that runs straight on furthest. A lead keeps its routed bends: its
 * corners move with its lane, and it adds none.
 *
 * A group whose leads would come within 2 px of a node box, run within 4 px along an edge outside
 * the group, cross an edge more often than its routed line did, or end off its boxes' sides is
 * left as its trunk (after one try packed BUS_LEAD_MIN_GAP apart). Tree buses (no hub) are left as routed.
 */
export function busLeads(
  routes: readonly Point[][],
  groups: ReadonlyArray<number | undefined>,
  hubOf: ReadonlyMap<number, number>,
  boxes: readonly BusLeadBox[],
  edgeEnds: ReadonlyArray<[number, number] | null>,
  gap: number = BUS_LEAD_GAP,
): Point[][] {
  const out = routes.map(r => r.map(p => ({ x: p.x, y: p.y })))
  const members = new Map<number, number[]>()
  groups.forEach((g, i) => { if (g !== undefined && hubOf.has(g) && (routes[i]?.length ?? 0) >= 2) (members.get(g) ?? members.set(g, []).get(g)!).push(i) })
  for (const [g, list] of members) {
    if (list.length < 2) continue
    const hub = hubOf.get(g)!
    // Orient every member from the hub's port outward.
    const oriented = list.map(i => (edgeEnds[i]?.[0] === hub ? routes[i] : [...routes[i]].reverse()))
    const P = oriented[0][0]
    if (oriented.some(r => Math.abs(r[0].x - P.x) > 0.5 || Math.abs(r[0].y - P.y) > 0.5)) continue
    const segs = oriented.map(segmentsOf)
    const n = list.length
    const shared: number[][] = list.map(() => new Array(n).fill(0))
    const cmp: number[][] = list.map(() => new Array(n).fill(0))
    const lane = list.map((_, i) => i)
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const s = sharedPrefix(segs[i], segs[j])
      shared[i][j] = shared[j][i] = s.len
      cmp[i][j] = Math.sign(s.ta - s.tb); cmp[j][i] = -cmp[i][j]
      if (s.identical) lane[j] = lane[i]
    }
    if (new Set(lane).size < 2) continue
    const others = routes.filter((_, i) => groups[i] !== g)
    // Under spacing pressure (a short side, a near edge) the band packs tighter before it gives up
    // and stays a trunk (Austin, 2026-12-12: a "maximum spacing pressure" before collapsing).
    for (const g0 of [...new Set([gap, BUS_LEAD_MIN_GAP])].filter(x => x <= gap)) {
      const leads = oriented.map((_, m) => leadOf(m, segs, shared, cmp, lane, g0))
      // A lead may not cross an edge, in the bus or outside it, more often than its routed line did.
      const ok = leads.every((lead, m) => clear(lead, boxes, edgeEnds[list[m]]!, others)
        && crossings(lead, [...others, ...leads.filter((_, k) => k !== m)]) <= crossings(oriented[m], [...others, ...oriented.filter((_, k) => k !== m)]))
      if (!ok) continue
      leads.forEach((lead, m) => { out[list[m]] = edgeEnds[list[m]]?.[0] === hub ? lead : lead.reverse() })
      break
    }
  }
  return out
}

function leadOf(m: number, all: Seg[][], shared: number[][], cmp: number[][], lane: number[], gap: number): Point[] {
  interface Piece { a: Point; b: Point; d: Dir; off: number }
  const segs = all[m]
  const pieces: Piece[] = []
  const mine = lane[m]
  // How far member j runs straight on from arc length t (its segment through t; members on one run
  // share it up to there, so the segment is the same run).
  const straightFrom = (j: number, t: number): number => {
    const s = all[j].find(x => x.at <= t + 1e-6 && x.at + x.len > t + 1e-6)
    return s ? s.at + s.len - t : 0
  }
  for (const s of segs) {
    // The lanes on this run where it starts, left to right (one member per lane).
    const byLane = new Map<number, number>()
    shared[m].forEach((l, j) => { if ((j === m || l > s.at + 1e-6) && !byLane.has(lane[j])) byLane.set(lane[j], j) })
    if (!byLane.has(mine)) byLane.set(mine, m)
    if (byLane.size < 2) { pieces.push({ a: s.a, b: s.b, d: s.d, off: 0 }); continue }
    const order = [...byLane.values()].sort((a, b) => cmp[a][b] || a - b)
    // The spine stays on the routed line: the lane that runs straight on furthest (ties: nearest
    // the middle, then leftmost), so the edge that goes straight through draws exactly as routed.
    const mid = (order.length - 1) / 2
    let spine = 0
    order.forEach((j, r) => {
      const d = straightFrom(j, s.at) - straightFrom(order[spine], s.at)
      if (d > 1e-6 || (Math.abs(d) <= 1e-6 && Math.abs(r - mid) < Math.abs(spine - mid))) spine = r
    })
    const rank = order.findIndex(j => lane[j] === mine)
    pieces.push({ a: s.a, b: s.b, d: s.d, off: (spine - rank) * gap })
  }
  // Left normal of a direction, screen coordinates.
  const N = (d: Dir): Dir => ({ x: d.y, y: -d.x })
  const shift = (p: Point, d: Dir, o: number): Point => { const l = N(d); return { x: p.x + l.x * o, y: p.y + l.y * o } }
  // The lead starts on the hub's side at its lane (the side runs across the first run's direction).
  const pts: Point[] = [shift(pieces[0].a, pieces[0].d, pieces[0].off)]
  for (let k = 0; k < pieces.length - 1; k++) {
    const p = pieces[k], q = pieces[k + 1]
    if (p.d.x === q.d.x && p.d.y === q.d.y) {
      if (p.off !== q.off) { pts.push(shift(p.b, p.d, p.off), shift(p.b, p.d, q.off)) }
    } else {
      const lp = N(p.d), lq = N(q.d)
      pts.push({ x: p.b.x + lp.x * p.off + lq.x * q.off, y: p.b.y + lp.y * p.off + lq.y * q.off })
    }
  }
  const last = pieces[pieces.length - 1]
  pts.push(shift(last.b, last.d, last.off))
  return dedupe(pts)
}

function dedupe(pts: Point[]): Point[] {
  const out: Point[] = []
  for (const p of pts) {
    const l = out[out.length - 1]
    if (!l || Math.abs(l.x - p.x) > 1e-9 || Math.abs(l.y - p.y) > 1e-9) out.push(p)
  }
  return out
}

/** Proper crossings between a route and a set of others (axis-parallel segments; touching is not crossing). */
function crossings(route: readonly Point[], others: readonly (readonly Point[])[]): number {
  let n = 0
  for (let k = 1; k < route.length; k++) for (const o of others) for (let j = 1; j < o.length; j++) {
    const [h, v] = Math.abs(route[k - 1].y - route[k].y) < 1e-9 ? [[route[k - 1], route[k]], [o[j - 1], o[j]]] : [[o[j - 1], o[j]], [route[k - 1], route[k]]]
    if (Math.abs(h[0].y - h[1].y) > 1e-9 || Math.abs(v[0].x - v[1].x) > 1e-9) continue
    if (v[0].x > Math.min(h[0].x, h[1].x) + 1e-9 && v[0].x < Math.max(h[0].x, h[1].x) - 1e-9
      && h[0].y > Math.min(v[0].y, v[1].y) + 1e-9 && h[0].y < Math.max(v[0].y, v[1].y) - 1e-9) n++
  }
  return n
}

/** A lead is clear when its ends meet their boxes' sides, it stays 2 px off every other node box and runs within 4 px along no edge outside its group. */
function clear(lead: readonly Point[], boxes: readonly BusLeadBox[], ends: [number, number], others: readonly (readonly Point[])[]): boolean {
  // Its far end, moved along the target's side with its lane, must still meet that side.
  const onSide = (p: Point, b: BusLeadBox) => (Math.abs(Math.abs(p.x - b.x) - b.hw) < 0.5 && Math.abs(p.y - b.y) <= b.hh - 2)
    || (Math.abs(Math.abs(p.y - b.y) - b.hh) < 0.5 && Math.abs(p.x - b.x) <= b.hw - 2)
  const first = lead[0], last = lead[lead.length - 1]
  if (!(onSide(first, boxes[ends[0]]) || onSide(first, boxes[ends[1]])) || !(onSide(last, boxes[ends[0]]) || onSide(last, boxes[ends[1]]))) return false
  for (let k = 1; k < lead.length; k++) {
    const a = lead[k - 1], b = lead[k]
    const minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x), minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y)
    for (let i = 0; i < boxes.length; i++) {
      const bx = boxes[i]
      // Its own end boxes: only the first and last segments touch them, at the port.
      const pad = (i === ends[0] || i === ends[1]) ? 0.5 : -2
      if (minX < bx.x + bx.hw - pad && maxX > bx.x - bx.hw + pad && minY < bx.y + bx.hh - pad && maxY > bx.y - bx.hh + pad) return false
    }
    const horizontal = Math.abs(a.y - b.y) < 1e-9
    for (const o of others) for (let j = 1; j < o.length; j++) {
      const c = o[j - 1], d = o[j]
      const oh = Math.abs(c.y - d.y) < 1e-9
      if (oh !== horizontal) continue
      const dist = horizontal ? Math.abs(c.y - a.y) : Math.abs(c.x - a.x)
      if (dist >= 4) continue
      const lo = Math.max(horizontal ? minX : minY, horizontal ? Math.min(c.x, d.x) : Math.min(c.y, d.y))
      const hi = Math.min(horizontal ? maxX : maxY, horizontal ? Math.max(c.x, d.x) : Math.max(c.y, d.y))
      if (hi - lo > 0.5) return false
    }
  }
  return true
}

/**
 * How much of a node side a packed bus band may fill before its arrowheads merge into a blob
 * (heimdall #546; Austin, 2026-12-12, option A: measure the pressure on each side, and past the
 * limit end the band in one shared arrowhead). Pressure is the band's span plus one arrowhead,
 * over the side's length. The bottom of a wide hub (six leads, 15 px of band on a 170 px side,
 * about 0.14) keeps one arrowhead per lead; five leads on a 20 px side (about 1.0) get one.
 */
export const BUS_HEAD_PRESSURE = 0.5

/** A node box by its centre and full size, as GraphCanvas measures it. */
export interface BusHeadBox { x: number; y: number; w: number; h: number }

/**
 * The shared arrowhead for each bus band that meets a node side under pressure (option A):
 * per edge index, the head's three corners (tip on the side, then the two base corners), or
 * undefined where the edge keeps its own arrowhead. A band is the members of one group whose
 * routes end on the same side of the same box (`groups` from orthogonalLayout, `routes` drawn from
 * source to target, so the end carries the arrowhead). `head` is the arrowhead's length and width
 * in px (the default edge marker: 7 marker units of a 1.25 px stroke).
 */
export function busBandHeads(
  routes: readonly (readonly Point[])[],
  groups: ReadonlyArray<number | undefined>,
  boxes: readonly BusHeadBox[],
  head = 8.75,
  limit = BUS_HEAD_PRESSURE,
): Array<Point[] | undefined> {
  const out: Array<Point[] | undefined> = routes.map(() => undefined)
  const bands = new Map<string, { members: number[]; box: number; dx: number; dy: number }>()
  routes.forEach((r, i) => {
    const g = groups[i]
    if (g === undefined || r.length < 2) return
    const end = r[r.length - 1], prev = r[r.length - 2]
    const dx = Math.sign(end.x - prev.x), dy = Math.sign(end.y - prev.y)
    if ((dx === 0) === (dy === 0)) return
    // The box whose side the route ends on, entering it along (dx, dy).
    const box = boxes.findIndex(b => dx !== 0
      ? Math.abs(end.x - (b.x - dx * b.w / 2)) < 0.75 && Math.abs(end.y - b.y) <= b.h / 2
      : Math.abs(end.y - (b.y - dy * b.h / 2)) < 0.75 && Math.abs(end.x - b.x) <= b.w / 2)
    if (box < 0) return
    const key = `${g}:${box}:${dx}:${dy}`
    const band = bands.get(key) ?? bands.set(key, { members: [], box, dx, dy }).get(key)!
    band.members.push(i)
  })
  for (const { members, box, dx, dy } of bands.values()) {
    if (members.length < 2) continue
    const b = boxes[box]
    const along = members.map(i => (dx !== 0 ? routes[i][routes[i].length - 1].y : routes[i][routes[i].length - 1].x))
    const lo = Math.min(...along), hi = Math.max(...along)
    const side = dx !== 0 ? b.h : b.w
    if ((hi - lo + head) / side <= limit) continue
    // The face the band meets, and the head drawn back from it against the direction of travel.
    const face = dx !== 0 ? b.x - dx * b.w / 2 : b.y - dy * b.h / 2
    const at = (t: number, s: number): Point => (dx !== 0 ? { x: face - dx * s, y: t } : { x: t, y: face - dy * s })
    const tri = [at((lo + hi) / 2, 0), at(lo - head / 2, head), at(hi + head / 2, head)]
    for (const i of members) out[i] = tri
  }
  return out
}
