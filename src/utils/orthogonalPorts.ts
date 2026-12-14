/**
 * The port rule (heimdall #587; Austin, reviewing #550: attachment points still looked random, with no
 * system that applied to every node).
 *
 * `planPorts()` runs after placement and before routing. It sees every edge end of the drawing together
 * and gives each one a side of its node and a port on that side; the router routes from those ports and
 * never moves an end. The rule, as a reader states it:
 *
 * > An edge end sits on the side of its node that faces the other end, and the ends on a side are spread
 * > evenly around its middle, in the order their edges head off, so their leads never cross. Many edges
 * > of one kind leaving or entering a side together share one port as a bus.
 *
 * In full, in the order it is applied:
 *
 * 1. **Side** (Austin's rule B, 2026-12-14).
 *    - Same row: the side toward the other node. If a node stands between them, the top (a U over the row).
 *    - Same column: top or bottom, toward the other node. If a node stands between them, the right (a U
 *      beside the column).
 *    - A tree edge (a parent's structural edge to a child in a lower row): the parent's bottom and the
 *      child's top, so a parent's children hang from one bus.
 *    - Otherwise the source end leaves by the top or bottom, toward the target's row, and the target end
 *      is entered from the left or right side facing the source: one L, one bend.
 * 2. **Bus.** On a side, more than `BUS_PORT_LIMIT` (4) ends of one direction (in or out) and one slot
 *    class (#554: tree, fan, relational, route) form one bus with one port (#443). Groups given in
 *    (`busTreeEdges`' tree buses) keep theirs: a tree bus's members share the parent's port.
 * 3. **Capacity.** A side has a port line every `PORT_LINE_STEP` (8 px) from its middle, `CORNER_MARGIN`
 *    (3 px) in from each corner. When a side has more units (lone ends and buses) than lines, first its
 *    lone ends are bused by direction and class (one port per side, direction and class, #590); then the
 *    units at the ends of its order go round the corner to the neighbouring side they turn toward.
 * 4. **Order.** Along a side, units are ordered by where their other ends are along the side's axis (for
 *    a bottom side, left to right by the other end's x); of two at the same place, the nearer one sits
 *    on the side it turns to; then by edge index.
 * 5. **Spacing.** The units are centred on the side, `SIDE_PORT_PITCH` (16 px) apart, or
 *    `SIDE_PORT_MIN_PITCH` (8 px) when 16 does not fit, on the side's port lines. A bus unit keeps room
 *    for its band of leads (`busLeads`, #546) beside it.
 *
 * Pure and deterministic: it reads cells, boxes, edges and classes only, so a pinned re-run of the same
 * cells plans the same ports.
 */

/** Distance between neighbouring ends on a node side: the lattice's lane pitch. */
export const SIDE_PORT_PITCH = 16
/** The pitch on a side too short to hold its ends 16 px apart: vision item 8's minimum port spacing. */
export const SIDE_PORT_MIN_PITCH = 8
/** The spacing of a side's port lines, on every side. */
export const PORT_LINE_STEP = 8
/** How far an end stays from its side's corners. */
export const CORNER_MARGIN = 3
/** Most edge ends of one direction and class a side keeps as separate ports before they share one (#443). */
const BUS_LIMIT = 4
/** A bus band's lead gap (busLeads, #546): the room a bus of k members keeps beside its port. */
const BAND_GAP = 3

/** The spacing of the port lines on a node's vertical sides: half the lane spacing, at least `SIDE_PORT_MIN_PITCH`. */
export function portLineStep(laneSpacing: number): number {
  return Math.max(SIDE_PORT_MIN_PITCH, Math.round(laneSpacing / 2))
}

/** 0 right, 1 bottom, 2 left, 3 top (the routers' order). */
export type PortSide = 0 | 1 | 2 | 3

export interface PortBox { x: number; y: number; hw: number; hh: number }

/** Where one edge end meets its node: a side and the port's offset from the side's middle (x on top/bottom, y on left/right). */
export interface PlannedPort { side: PortSide; offset: number }

export interface PortPlanInput {
  boxes: readonly PortBox[]
  col: ArrayLike<number>
  row: ArrayLike<number>
  /** Per edge: [source, target] node indices, or null for an edge not drawn (self-loop, unknown end). */
  edgeEnds: ReadonlyArray<readonly [number, number] | null>
  /** Per edge: 0 tree, 1 fan (a page's structural edge to a view), 2 relational, 3 route (#554). */
  slotClass: ReadonlyArray<number>
  /** Bus groups given in (busTreeEdges' tree buses), per edge. */
  groups?: ReadonlyArray<number | undefined>
  /** Hub node per given group; a group without one is a tree bus, its hub the source (the parent). */
  hubOf?: ReadonlyMap<number, number>
  /** Declare buses at all (the layout's `hubBuses`). Default true. */
  buses?: boolean
}

export interface PortPlan {
  /** Per edge: [source port, target port], or null for an edge not drawn. */
  ports: Array<[PlannedPort, PlannedPort] | null>
  /** Bus group per edge: the groups given in and the ones the plan declared. */
  groups: Array<number | undefined>
  /** Hub node per declared group (given hubs kept). */
  hubOf: Map<number, number>
  /** Units that went round a corner (step 3). */
  turned: number
}

interface End { edge: number; role: 0 | 1; node: number; other: number }

const sideToward = (dx: number, dy: number): PortSide => (dx !== 0 ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3))

/** The offsets of a side's port lines from its middle: 0, ±8, ±16, ... while 3 px clear of the corners. */
export function portLines(half: number): number[] {
  const out = [0]
  for (let k = 1; k * PORT_LINE_STEP <= half - CORNER_MARGIN; k++) out.push(-k * PORT_LINE_STEP, k * PORT_LINE_STEP)
  return out.sort((a, b) => a - b)
}

export function planPorts(input: PortPlanInput): PortPlan {
  const { boxes, col, row, edgeEnds, slotClass } = input
  const buses = input.buses !== false
  const n = boxes.length
  const groups: Array<number | undefined> = edgeEnds.map((_, i) => input.groups?.[i])
  const hubOf = new Map<number, number>(input.hubOf ?? [])
  let nextGroup = 0
  for (const g of groups) if (g !== undefined && g >= nextGroup) nextGroup = g + 1
  const hubEnd = (ei: number): number => {
    const g = groups[ei]
    return g === undefined ? -1 : (hubOf.get(g) ?? edgeEnds[ei]![0])
  }

  // Cells by row and by column, for "a node stands between them".
  const byRow = new Map<number, number[]>(), byCol = new Map<number, number[]>()
  for (let i = 0; i < n; i++) {
    ;(byRow.get(row[i]) ?? byRow.set(row[i], []).get(row[i])!).push(col[i])
    ;(byCol.get(col[i]) ?? byCol.set(col[i], []).get(col[i])!).push(row[i])
  }
  const between = (list: number[] | undefined, a: number, b: number) => {
    const lo = Math.min(a, b), hi = Math.max(a, b)
    return list !== undefined && list.some(v => v > lo && v < hi)
  }
  // A node on the run from `from` (excluded) to `to` (included) along one row's or column's list.
  const onRun = (list: number[] | undefined, from: number, to: number) =>
    list !== undefined && list.some(v => (to > from ? v > from && v <= to : v < from && v >= to))
  // Straight edges (same row or column, nothing between): both ends take one offset, so the edge stays straight.
  const straight = edgeEnds.map(() => false)

  // ─── 1. sides ───────────────────────────────────────────────────────────────
  const sides: Array<[PortSide, PortSide] | null> = edgeEnds.map((e, ei) => {
    if (!e) return null
    const [s, t] = e
    const dc = col[t] - col[s], dr = row[t] - row[s]
    if (dr === 0 && dc === 0) return [0, 0]
    if (dr === 0) {
      if (between(byRow.get(row[s]), col[s], col[t])) return [3, 3]
      straight[ei] = true
      return [sideToward(dc, 0), sideToward(-dc, 0)]
    }
    if (dc === 0) {
      if (between(byCol.get(col[s]), row[s], row[t])) return [0, 0]
      straight[ei] = true
      return [sideToward(0, dr), sideToward(0, -dr)]
    }
    if (slotClass[ei] === 0 && dr > 0) return [1, 3]
    // The L: down (or up) the source's column, then along the target's row into its side. Where a node
    // stands on it, the other L: along the source's row, then into the target's top or bottom. Where a
    // node stands on both, a Z: the source's bottom (or top) to the target's top (or bottom).
    if (!onRun(byCol.get(col[s]), row[s], row[t]) && !onRun(byRow.get(row[t]), col[t], col[s])) return [sideToward(0, dr), sideToward(-dc, 0)]
    if (!onRun(byRow.get(row[s]), col[s], col[t]) && !onRun(byCol.get(col[t]), row[t], row[s])) return [sideToward(dc, 0), sideToward(0, -dr)]
    return [sideToward(0, dr), sideToward(0, -dr)]
  })
  // A given group's members share their hub's side: the first member's.
  const groupSide = new Map<number, PortSide>()
  edgeEnds.forEach((e, ei) => {
    const g = groups[ei], sd = sides[ei]
    if (!e || g === undefined || !sd) return
    const at = hubEnd(ei) === e[0] ? 0 : 1
    const known = groupSide.get(g)
    if (known === undefined) groupSide.set(g, sd[at]); else sd[at] = known
  })

  // Ends per node side.
  const sideEnds = new Map<number, End[]>()
  const key = (node: number, side: number) => node * 4 + side
  const addEnd = (k: number, end: End) => { (sideEnds.get(k) ?? sideEnds.set(k, []).get(k)!).push(end) }
  edgeEnds.forEach((e, ei) => {
    const sd = sides[ei]
    if (!e || !sd) return
    addEnd(key(e[0], sd[0]), { edge: ei, role: 1, node: e[0], other: e[1] })
    addEnd(key(e[1], sd[1]), { edge: ei, role: 0, node: e[1], other: e[0] })
  })
  // An end shares its group's port when it is its group's hub end.
  const isShared = (end: End) => groups[end.edge] !== undefined && hubEnd(end.edge) === end.node && (end.role === 1) === (edgeEnds[end.edge]![0] === end.node)

  // ─── 2. buses ───────────────────────────────────────────────────────────────
  const declare = (members: number[], hub: number) => {
    for (const ei of members) groups[ei] = nextGroup
    hubOf.set(nextGroup, hub)
    nextGroup++
  }
  // Buses of `limit`+1 or more lone ends of one direction and class on a side; the largest first, an edge
  // that qualifies at both its ends joining the larger.
  const busSides = (limit: number, only?: number) => {
    const cands: Array<{ k: number; node: number; members: number[] }> = []
    for (const [k, list] of sideEnds) {
      if (only !== undefined && k !== only) continue
      const by = new Map<number, number[]>()
      for (const end of list) {
        if (groups[end.edge] !== undefined) continue
        const c = end.role * 4 + slotClass[end.edge]
        ;(by.get(c) ?? by.set(c, []).get(c)!).push(end.edge)
      }
      for (const [, members] of [...by.entries()].sort((a, b) => a[0] - b[0])) if (members.length > limit) cands.push({ k, node: Math.floor(k / 4), members })
    }
    cands.sort((a, b) => b.members.length - a.members.length || a.k - b.k)
    for (const c of cands) {
      const free = c.members.filter(ei => groups[ei] === undefined)
      if (free.length > limit && free.length >= 2) declare(free, c.node)
    }
  }
  if (buses) busSides(BUS_LIMIT)

  // ─── 3. capacity, 4. order ──────────────────────────────────────────────────
  // A side's units: one per group whose hub end is here, one per other end. A unit's place along the side
  // is where its other ends are (their mean for a bus).
  interface Unit { ends: End[]; at: number; dist: number; edge: number; turned: boolean }
  const along = (side: number, node: number) => (side === 1 || side === 3 ? boxes[node].x : boxes[node].y)
  const unitsOf = (k: number, turned: Set<number>): Unit[] => {
    const list = sideEnds.get(k) ?? []
    const side = k % 4, node = Math.floor(k / 4)
    const byGroup = new Map<number, End[]>()
    const units: Unit[] = []
    for (const end of list) {
      if (isShared(end)) { const g = groups[end.edge]!; (byGroup.get(g) ?? byGroup.set(g, []).get(g)!).push(end) }
      else units.push(mkUnit([end]))
    }
    for (const ends of byGroup.values()) units.push(mkUnit(ends))
    function mkUnit(ends: End[]): Unit {
      const at = ends.reduce((sum, e) => sum + along(side, e.other), 0) / ends.length
      const dist = ends.reduce((sum, e) => sum + Math.abs(along(side ^ 1, e.other) - along(side ^ 1, node)), 0) / ends.length
      const edge = Math.min(...ends.map(e => e.edge))
      return { ends, at, dist, edge, turned: ends.some(e => turned.has(e.edge * 2 + e.role)) }
    }
    const mid = along(side, node)
    // Of two at one place, the nearer sits on the side it turns to: after the farther when that is the
    // far end of the order (past the middle), before it otherwise.
    units.sort((a, b) => a.at - b.at || (a.at >= mid ? b.dist - a.dist : a.dist - b.dist) || a.edge - b.edge)
    return units
  }
  const halfOf = (k: number) => (k % 4 === 1 || k % 4 === 3 ? boxes[Math.floor(k / 4)].hw : boxes[Math.floor(k / 4)].hh)
  const turnedEnds = new Set<number>()
  let turned = 0
  // Sides over capacity: bus their lone ends, then send the outermost units round the corner. A unit goes
  // round one corner at most; what a side still cannot hold shares its outermost line (never dropped).
  for (let pass = 0; pass < 4; pass++) {
    let moved = false
    for (const k of [...sideEnds.keys()].sort((a, b) => a - b)) {
      const capacity = portLines(halfOf(k)).length
      if (unitsOf(k, turnedEnds).length <= capacity) continue
      if (buses) busSides(1, k)
      let units = unitsOf(k, turnedEnds)
      const side = k % 4, node = Math.floor(k / 4)
      // The neighbouring sides: before the first unit and after the last (top/bottom run left to right,
      // left/right top to bottom).
      const [before, after] = side === 1 || side === 3 ? [2, 0] : [3, 1]
      let lo = 0, hi = units.length - 1
      while (hi - lo + 1 > capacity) {
        const first = units[lo], last = units[hi]
        const mid = along(side, node)
        const pickFirst = !first.turned && (last.turned || mid - first.at >= last.at - mid)
        const u = pickFirst ? first : !last.turned ? last : null
        if (!u) break
        const to = key(node, pickFirst ? before : after)
        const list = sideEnds.get(k)!
        for (const end of u.ends) {
          list.splice(list.indexOf(end), 1)
          addEnd(to, end)
          turnedEnds.add(end.edge * 2 + end.role)
          const sd = sides[end.edge]!
          sd[end.role === 1 ? 0 : 1] = (pickFirst ? before : after) as PortSide
        }
        turned++
        moved = true
        if (pickFirst) lo++; else hi--
      }
      units = unitsOf(k, turnedEnds)
    }
    if (!moved) break
  }

  // ─── 5. spacing ─────────────────────────────────────────────────────────────
  // Sides busiest first. A straight edge's end on a later side takes the offset its other end got, and the
  // rest of that side is spaced around it, so the edge stays one straight segment.
  const offsetOf = new Map<number, number>() // edge * 2 + role -> offset
  const sideOrder = [...sideEnds.keys()].map(k => ({ k, u: unitsOf(k, turnedEnds).length })).sort((a, b) => b.u - a.u || a.k - b.k)
  for (const { k } of sideOrder) {
    const units = unitsOf(k, turnedEnds)
    if (!units.length) continue
    const half = halfOf(k)
    const lines = portLines(half)
    const room = half - CORNER_MARGIN
    // Half the band a bus keeps beside its port.
    const ext = units.map(u => (u.ends.length > 1 ? ((u.ends.length - 1) * BAND_GAP) / 2 : 0))
    const fixed = units.map(u => {
      if (u.ends.length !== 1 || u.turned || !straight[u.ends[0].edge]) return undefined
      return offsetOf.get(u.ends[0].edge * 2 + (1 - u.ends[0].role))
    })
    const gap = (i: number, pitch: number) => pitch + ext[i - 1] + ext[i]
    const place = (pitch: number): number[] => {
      const pos: number[] = new Array(units.length)
      const pins = fixed.map((f, i) => (f === undefined ? -1 : i)).filter(i => i >= 0)
      if (!pins.length) {
        pos[0] = 0
        for (let i = 1; i < units.length; i++) pos[i] = pos[i - 1] + gap(i, pitch)
        const shift = (pos[0] - ext[0] + pos[pos.length - 1] + ext[ext.length - 1]) / 2
        return pos.map(p => p - shift)
      }
      for (const i of pins) pos[i] = fixed[i]!
      // Before the first pin and after the last, outward at the pitch; between two, spread evenly.
      for (let i = pins[0] - 1; i >= 0; i--) pos[i] = pos[i + 1] - gap(i + 1, pitch)
      for (let i = pins[pins.length - 1] + 1; i < units.length; i++) pos[i] = pos[i - 1] + gap(i, pitch)
      for (let q = 0; q + 1 < pins.length; q++) {
        const a = pins[q], b = pins[q + 1]
        for (let i = a + 1; i < b; i++) pos[i] = pos[a] + ((pos[b] - pos[a]) * (i - a)) / (b - a)
      }
      return pos
    }
    const fits = (pos: number[]) => pos[0] - ext[0] >= -room - 1e-9 && pos[pos.length - 1] + ext[ext.length - 1] <= room + 1e-9
    let pos = place(SIDE_PORT_PITCH)
    if (!fits(pos)) pos = place(SIDE_PORT_MIN_PITCH)
    // On the side's lines: each unit on the nearest line at least a line step past the last one placed (an
    // even count at 8 px sits 4 px off the middle); a pinned unit keeps its pin. What runs off the end of the
    // side is pulled back in whole lines; a side over its lines' capacity shares its outermost line.
    const out: number[] = []
    for (let i = 0; i < pos.length; i++) {
      if (fixed[i] !== undefined) { out.push(fixed[i]!); continue }
      const want = Math.min(room, Math.max(-room, pos[i]))
      let best = lines.reduce((b, l) => (Math.abs(l - want) < Math.abs(b - want) - 1e-9 ? l : b), lines[0])
      const prev = out[i - 1]
      if (prev !== undefined && best < prev + PORT_LINE_STEP + ext[i - 1] + ext[i] - 1e-9) {
        best = lines.find(l => l >= prev + PORT_LINE_STEP + ext[i - 1] + ext[i] - 1e-9) ?? lines[lines.length - 1]
      }
      out.push(best)
    }
    if (fixed.every(f => f === undefined)) {
      while (out.length && out[out.length - 1] + ext[ext.length - 1] > room + 1e-9 && out[0] - PORT_LINE_STEP - ext[0] >= -room - 1e-9) {
        for (let i = 0; i < out.length; i++) out[i] -= PORT_LINE_STEP
      }
    }
    units.forEach((u, i) => { for (const end of u.ends) offsetOf.set(end.edge * 2 + end.role, out[i]) })
  }

  const ports: Array<[PlannedPort, PlannedPort] | null> = edgeEnds.map((e, ei) => {
    const sd = sides[ei]
    if (!e || !sd) return null
    return [{ side: sd[0], offset: offsetOf.get(ei * 2 + 1) ?? 0 }, { side: sd[1], offset: offsetOf.get(ei * 2) ?? 0 }]
  })
  return { ports, groups, hubOf, turned }
}
