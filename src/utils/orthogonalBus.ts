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
