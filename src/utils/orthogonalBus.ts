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
 * branch and do not cut each other. Returns, per edge index, the branch points from the far end
 * (undefined for an edge in no group, or a group of one). A branch of fewer than two points means
 * the member has no run of its own.
 */
export function busBranches(
  routes: readonly (readonly Point[])[],
  groups: ReadonlyArray<number | undefined>,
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
            if (horizontal ? (Math.abs(c.y - d.y) >= eps || Math.abs(c.y - a.y) >= eps) : (Math.abs(c.x - d.x) >= eps || Math.abs(c.x - a.x) >= eps)) continue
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
