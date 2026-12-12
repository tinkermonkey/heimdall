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
 * becomes one group. An edge that qualifies at both its ends joins the larger group (ties: lower
 * node index, side, then incoming before outgoing) and counts once. Edges already in a group
 * (the tree buses of `busTreeEdges`) keep it. Returns null when no side crowds.
 */
export function declareHubBuses(
  routes: readonly Point[][],
  edgeEnds: ReadonlyArray<[number, number] | null>,
  boxes: readonly HubBusBox[],
  existing: ReadonlyArray<number | undefined>,
  limit: number = BUS_PORT_LIMIT,
): HubBuses | null {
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
  const candidates = [...ends.entries()].filter(([, l]) => l.length > limit)
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
  if (!candidates.length) return null
  const groups = [...existing]
  const hubOf = new Map<number, number>()
  let next = 0
  for (const g of existing) if (g !== undefined && g >= next) next = g + 1
  for (const [key, list] of candidates) {
    const members = list.filter(i => groups[i] === undefined)
    if (members.length <= limit) continue
    for (const i of members) groups[i] = next
    hubOf.set(next, Math.floor(key / 8))
    next++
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
 */
export function busBranches(
  routes: readonly (readonly Point[])[],
  groups: ReadonlyArray<number | undefined>,
  tolerance: number = BUS_LEAD_TOLERANCE,
): Array<Point[] | undefined> {
  const eps = 0.5
  const same = (a: Point, b: Point) => Math.abs(a.x - b.x) < eps && Math.abs(a.y - b.y) < eps
  const members = new Map<number, number[]>()
  groups.forEach((g, i) => { if (g !== undefined && (routes[i]?.length ?? 0) >= 2) (members.get(g) ?? members.set(g, []).get(g)!).push(i) })
  const out: Array<Point[] | undefined> = routes.map(() => undefined)
  for (const list of members.values()) {
    if (list.length < 2) continue
    for (const i of list) {
      const pts = routes[i]
      const first = pts[0], last = pts[pts.length - 1]
      const others = list.filter(j => j !== i).map(j => routes[j])
      // The shared end is the port, the end most siblings also end at; walk from the other end.
      const meets = (p: Point) => others.filter(o => same(o[0], p) || same(o[o.length - 1], p)).length
      const walk = meets(first) > meets(last) ? [...pts].reverse() : [...pts]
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
 * Distance between neighbouring leads of a declared bus (heimdall #546), when the ribbon fits: a
 * lattice track apart, less a pixel so busBranches never mistakes two routes on neighbouring
 * 16 px tracks for one ribbon. At fit-to-view (about 0.45 zoom on a real model) 4 px leads
 * merged into one strand; 15 px leads read as separate lines.
 */
export const BUS_LEAD_GAP = 15
/** Narrowest gap a ribbon may fall back to before the bus stays one trunk (vision item 5's 8 px). */
export const BUS_LEAD_MIN_GAP = 8
/** The tolerance busBranches needs to see a ribbon's neighbouring leads as one shared run. */
export const BUS_LEAD_TOLERANCE = BUS_LEAD_GAP + 0.5
// Most bends a lead may draw with (vision item 2's bound, the router's own cap).
const MAX_LEAD_BENDS = 4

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
 * as "a collection of side by side leads rather than a fully collapse"). The router draws a bus
 * as one trunk its members share from the hub's single port; here every member gets its own lane
 * on each run it shares, `gap` apart, in the order the members leave it (a member that turns off
 * to the left runs on the left, the earliest leaver outermost, so no two leads cross inside the
 * ribbon). On each run one lane, the spine, stays on the routed line: the member that runs
 * straight on furthest, so an edge that goes straight through draws exactly as routed. The first
 * `stub` px off the port stays one shared line, so the bus still meets the hub at one port with
 * one arrowhead; the other members join it with a short step across (two bends each). Members
 * with identical routes share a lane.
 *
 * A group whose leads would come within 2 px of a node box, run within 4 px along an edge outside
 * the group, or cross an outside edge its routed line did not cross is tried again with a narrower gap (down to 8 px), then left as its trunk; so is one whose
 * leads would need more than 4 bends. Tree buses (no hub) are left as routed.
 */
export function busLeads(
  routes: readonly Point[][],
  groups: ReadonlyArray<number | undefined>,
  hubOf: ReadonlyMap<number, number>,
  boxes: readonly BusLeadBox[],
  edgeEnds: ReadonlyArray<[number, number] | null>,
  stub: number,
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
    const lanes = new Set(lane).size
    if (lanes < 2) continue
    const others = routes.filter((_, i) => groups[i] !== g)
    // The full gap, then narrower ones down to 8 px; narrower than that the leads merge into one
    // strand at fit-to-view, and the bus is clearer as its trunk.
    for (const g0 of [...new Set([gap, gap * 0.75, BUS_LEAD_MIN_GAP])].filter(g => g >= BUS_LEAD_MIN_GAP && g <= gap)) {
      // Where the leads step off the shared line: past the stub, and past every member that turns
      // off within two gaps of it (that member leaves from the shared line as routed, and no lead
      // steps across its path).
      let step = stub
      for (let moved = true; moved;) {
        moved = false
        for (const sg of segs) {
          const end = sg[0].len
          if (end > step - 1e-6 && end < step + 2 * g0) { step = end + g0; moved = true }
        }
      }
      const leads = oriented.map((_, m) => leadOf(m, segs, shared, cmp, lane, step, g0, oriented.map(r => r.length - 2)))
      // Vision item 2: no edge over 4 bends. A lead that would need more (two for the step off the
      // shared stub) leaves the whole bus as its trunk, so the lanes stay in order.
      // Nor may a lead cross an edge, in the bus or outside it, more often than its routed line did.
      const ok = leads.every((lead, m) => clear(lead, boxes, edgeEnds[list[m]]!, others)
        && lead.length - 2 <= Math.max(MAX_LEAD_BENDS, oriented[m].length - 2)
        && crossings(lead, [...others, ...leads.filter((_, k) => k !== m)]) <= crossings(oriented[m], [...others, ...oriented.filter((_, k) => k !== m)]))
      if (!ok) continue
      leads.forEach((lead, m) => { out[list[m]] = edgeEnds[list[m]]?.[0] === hub ? lead : lead.reverse() })
      break
    }
  }
  return out
}

function leadOf(m: number, all: Seg[][], shared: number[][], cmp: number[][], lane: number[], stub: number, gap: number, bends: readonly number[]): Point[] {
  interface Piece { a: Point; b: Point; d: Dir; off: number }
  const segs = all[m]
  const pieces: Piece[] = []
  const mine = lane[m]
  const at = (s: Seg, t: number): Point => ({ x: s.a.x + s.d.x * (t - s.at), y: s.a.y + s.d.y * (t - s.at) })
  // How far member j runs straight on from arc length t (its segment through t; members on one run
  // share it up to there, so the segment is the same run).
  const straightFrom = (j: number, t: number): number => {
    const s = all[j].find(x => x.at <= t + 1e-6 && x.at + x.len > t + 1e-6)
    return s ? s.at + s.len - t : 0
  }
  segs.forEach((s, k) => {
    const end = s.at + s.len
    let from = s.at
    if (k === 0) {
      // The stub off the port is one line for the whole bus (`stub` is where the leads step off it).
      const cut = Math.min(end, stub)
      pieces.push({ a: s.a, b: at(s, cut), d: s.d, off: 0 })
      if (end - cut < 0.5) return
      from = cut
    }
    // The lanes on this run where it starts, left to right (one member per lane).
    const byLane = new Map<number, number>()
    shared[m].forEach((l, j) => { if ((j === m || l > from + 1e-6) && !byLane.has(lane[j])) byLane.set(lane[j], j) })
    if (!byLane.has(mine)) byLane.set(mine, m)
    if (byLane.size < 2) { pieces.push({ a: at(s, from), b: s.b, d: s.d, off: 0 }); return }
    const order = [...byLane.values()].sort((a, b) => cmp[a][b] || a - b)
    // The spine stays on the routed line: the lane that runs straight on furthest (ties: nearest
    // the middle, then leftmost), so the edge that goes straight through draws exactly as routed.
    // Off a straight stub every other lane steps aside with two bends, so there a lead that
    // has no bends to spare (vision item 2: at most 4) takes the spine first.
    const forked = k === 0
    const tight = (j: number) => (forked && bends[j] + 2 > MAX_LEAD_BENDS ? 1 : 0)
    const mid = (order.length - 1) / 2
    let spine = 0
    order.forEach((j, r) => {
      const t = tight(j) - tight(order[spine])
      const d = straightFrom(j, from) - straightFrom(order[spine], from)
      if (t > 0 || (t === 0 && (d > 1e-6 || (Math.abs(d) <= 1e-6 && Math.abs(r - mid) < Math.abs(spine - mid))))) spine = r
    })
    const rank = order.findIndex(j => lane[j] === mine)
    pieces.push({ a: at(s, from), b: s.b, d: s.d, off: (spine - rank) * gap })
  })
  // Left normal of a direction, screen coordinates.
  const L = (d: Dir): Dir => ({ x: d.y, y: -d.x })
  const shift = (p: Point, d: Dir, o: number): Point => { const l = L(d); return { x: p.x + l.x * o, y: p.y + l.y * o } }
  const pts: Point[] = [{ ...pieces[0].a }]
  for (let k = 0; k < pieces.length - 1; k++) {
    const p = pieces[k], q = pieces[k + 1]
    if (p.d.x === q.d.x && p.d.y === q.d.y) {
      if (p.off !== q.off) { pts.push(shift(p.b, p.d, p.off), shift(p.b, p.d, q.off)) }
    } else {
      const lp = L(p.d), lq = L(q.d)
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
