/**
 * The port rule (heimdall #587; Austin, reviewing #550: attachment points still looked random, with no
 * system that applied to every node).
 *
 * `planPorts()` runs after placement and before routing. It sees every edge end of the drawing together
 * and gives each one a side of its node and a port on that side; both routers (the lattice, and the
 * channel router since #587) route from those ports and never move an end. The rule, as a reader states it:
 *
 * > An edge is drawn as the simplest shape its cells allow: straight, one L, a U round what stands
 * > between, or a Z. Each end sits on the side its shape leaves by, and the ends on a side are spread
 * > evenly around its middle in the order their leads turn away, so the leads do not cross. A side that
 * > cannot hold its ends sends some round the corner, and only when its node is full do ends of one kind
 * > share one port as a bus.
 *
 * In full, in the order it is applied:
 *
 * 1. **Shape and sides** (Austin's rule B, 2026-12-14).
 *    - Same row or column, nothing between: straight, the sides facing each other.
 *    - Otherwise an L, of its two: (1) the source leaves by its top or bottom toward the target's row, and
 *      the target is entered from its left or right side facing the source; (2) the source leaves by its
 *      side toward the target's column, and the target is entered from its top or bottom. Where a node
 *      stands on one L's legs, the other. Where both are clear, the one whose legs cross fewer legs already
 *      planned (straight edges and the Ls with one choice, then these, narrowest first), (1) on a tie
 *      (Austin's rule B, amended 2026-12-14: "let the planner pick between an edge's two Ls based on the
 *      number of crossings it makes").
 *    - A **detour** otherwise: a U (same row or column, a node between) or a Z (nodes on both Ls). It runs
 *      out of its ends into one gap between rows (both ends on tops or bottoms) or between columns (on
 *      left or right sides), along it, and in. Of the gaps its legs reach without passing a node it takes
 *      the one whose legs cross the fewest legs already planned (straight edges and Ls first, then the
 *      detours, narrowest first, so wider ones nest round them; a gap whose lanes are already all taken
 *      along the run counts as crossing them all), each gap further out than the ones beside its ends
 *      counting as one more crossing; then the nearer gap; then the less crowded; then the first (top,
 *      left). Where no gap qualifies the edge keeps the Z from its source's bottom (top) to its target's
 *      top (bottom), and the router finds its way.
 * 2. **Bus.** Only for capacity (step 3; Austin, 2026-12-14, replacing #443's trigger of more than 4 ends
 *    of one direction and class): a side that cannot hold its ends once ends have turned round its corners
 *    buses them, one port per side, direction (in or out) and slot class (#554: tree, fan, relational,
 *    route). Groups given in by the caller keep theirs. A bus shares the hub's port only:
 *    each member keeps its own side at its other end. The same holds for a side whose ends the router
 *    could not reach from their own ports (`busEnds`): the layout plans again with that side bused (#590,
 *    "bus rather than cross a node"), so no router takes an end off its planned side to draw an edge.
 * 3. **Capacity.** A side has a port line every `PORT_LINE_STEP` (8 px) from its middle, `CORNER_MARGIN`
 *    (3 px) in from each corner; a bus keeps room for its band of leads (`busLeads`, #546). A side that
 *    cannot hold its units (lone ends and buses) sends the unit at an end of its order round the corner,
 *    to the neighbouring side it turns toward, while that side has room. When none has, the side's lone
 *    ends are bused by direction and class (one port per side, direction and class, #590) and the rest
 *    go round the corner as before; while it is still full, its neighbouring sides bus theirs too, to
 *    take its ends. What a full node still cannot hold is counted (`stacked`), never dropped.
 * 4. **Order.** Along a side the units are ordered by where their leads turn (`comparePortLeads`): those
 *    turning toward the start of the side first, the nearest turn outermost; then straight leads; then those
 *    turning toward the end, the nearest turn outermost. Of two Us the narrower turns nearer, so Us nest; a
 *    unit that went round a corner turns at once. A lead's turn is where its shape bends: an L's at the other
 *    end's port, a U's and a Z's in its gap. The lattice router routes from this order as planned; the channel
 *    router, whose routes may bend where the plan's shapes do not, deals the side's same lines again by
 *    this rule, with the turns read from its drawn paths (orthogonalChannelRouter.ts).
 * 5. **Spacing.** The units are centred on the side, `SIDE_PORT_PITCH` (16 px) apart, or
 *    `SIDE_PORT_MIN_PITCH` (8 px) when 16 does not fit, each on a port line. A straight edge's second end
 *    takes its first end's offset, so it stays one segment, when that offset is free on its side.
 *    Sides are spaced busiest first. Two facing sides (a node's bottom and the top of the node right
 *    below it; a right and a left in one row) send their leads into one gap: a side keeps off the lines
 *    its facing side took, but for a straight edge between them, while it can.
 *
 * Self-loops are not drawn by the layout and get no ports. Pure and deterministic: it reads cells, boxes,
 * edges and classes only, so a re-run on the same cells plans the same ports.
 */

/** Distance between neighbouring ends on a node side: the lattice's lane pitch. */
export const SIDE_PORT_PITCH = 16
/** The pitch on a side too short to hold its ends 16 px apart: vision item 8's minimum port spacing. */
export const SIDE_PORT_MIN_PITCH = 8
/** The spacing of a side's port lines, on every side. */
export const PORT_LINE_STEP = 8
/** How far an end stays from its side's corners. */
export const CORNER_MARGIN = 3
/** A bus band's lead gap (busLeads, #546): the room a bus of k members keeps beside its port. */
const BAND_GAP = 3

/** The spacing of the port lines on a node's vertical sides: half the lane spacing, at least `SIDE_PORT_MIN_PITCH`. */
export function portLineStep(laneSpacing: number): number {
  return Math.max(SIDE_PORT_MIN_PITCH, Math.round(laneSpacing / 2))
}

/** Port-line offsets from a cell centre: 0, then +-step, +-2step ... up to `max` each side, 3 px inside `half` (CORNER_MARGIN). */
export function portOffsets(half: number, step: number, max: number): number[] {
  const out = [0]
  for (let k = 1; k <= max && k * step <= half - CORNER_MARGIN; k++) { out.push(-k * step); out.push(k * step) }
  return out.sort((a, b) => a - b)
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
  /** Bus groups given in by the caller, per edge (`orthogonalLayout` declares none: the plan declares the hub buses). */
  groups?: ReadonlyArray<number | undefined>
  /** Hub node per given group; a group without one has its hub at the source. */
  hubOf?: ReadonlyMap<number, number>
  /** Declare buses at all (the layout's `hubBuses`). Default true. */
  buses?: boolean
  /** Lanes in each gap between rows or columns (the router's `lanes`). Default 4. */
  lanes?: number
  /**
   * Edge ends (edge * 2, + 1 for the source end) the router could not reach from their own ports: once
   * capacity is settled (step 3), each side holding one buses its lone ends as a full side does, so the
   * router reaches them on one port (#590, "bus rather than cross a node").
   */
  busEnds?: ReadonlySet<number>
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
  /** Units placed on a line another unit of their side already holds: a node too full for its ends. */
  stacked: number
  /**
   * Per edge: a detour's gap (step 1), between rows (`row`, `at` a row index + 0.5) or columns; undefined
   * for an edge that is not a detour or kept the Z it had when no gap qualified.
   */
  gaps: Array<{ row: boolean; at: number } | undefined>
}

/**
 * What step 4 orders a side's units by (#630): where the unit's lead turns, as `planPorts` reads it from the plan's
 * shapes and the channel router reads it from the paths it drew. `sign` -1 turns toward the side's start, 0 goes
 * straight on, +1 turns toward its end; `dist` how far out the turn is (the router, which orders by the turn's side
 * alone or by its final track, gives what it has); `at` where the lead leaves along the side; `edge` the lowest
 * edge of the unit.
 */
export interface PortLead { sign: number; dist: number; at: number; edge: number }

/**
 * Step 4's order, the one rule both callers apply (#630): those turning toward the start first, the nearest turn
 * outermost; then straight leads; then those turning toward the end, the nearest turn outermost; within one kind,
 * by where the leads leave, then by edge.
 */
export function comparePortLeads(a: PortLead, b: PortLead): number {
  return a.sign - b.sign || (a.sign < 0 ? a.dist - b.dist : a.sign > 0 ? b.dist - a.dist : 0) || a.at - b.at || a.edge - b.edge
}

type Shape = 'straight' | 'L' | 'U' | 'Z'
interface End { edge: number; role: 0 | 1; node: number; other: number }
interface Unit { ends: End[]; at: number; sign: number; dist: number; edge: number; turned: boolean; ext: number }

const sideToward = (dx: number, dy: number): PortSide => (dx !== 0 ? (dx > 0 ? 0 : 2) : (dy > 0 ? 1 : 3))
const EPS = 1e-9

/**
 * One plan, route and re-plan round of a drawing (#590, "bus rather than cross a node"; the rule lives here once, for
 * the lattice and the channel router alike): plan the ports, route from them, and, while the router left ends it
 * could not reach from their own ports, plan again with the sides holding them bused (`PortPlanInput.busEnds`), up
 * to two rounds, keeping the new plan's routing only when it leaves fewer edges short. The two routers differ
 * only in what they route and how they count what they could not: `route` takes a plan and returns the routing,
 * `unreached` lists its edges the plan's ports did not carry, `cost` scores it (lower is better; a round that does
 * not lower it ends the loop). `enabled` false (the layout's `hubBuses: false`) plans and routes once.
 */
export function planAndRoute<R>(opts: {
  plan: (busEnds?: ReadonlySet<number>) => PortPlan
  route: (plan: PortPlan) => R
  unreached: (routed: R) => ReadonlyArray<number>
  cost: (routed: R) => number
  enabled: boolean
}): { plan: PortPlan; routed: R } {
  let plan = opts.plan()
  let routed = opts.route(plan)
  const busEnds = new Set<number>()
  for (let round = 0; round < 2 && opts.enabled && opts.unreached(routed).length > 0; round++) {
    const before = busEnds.size
    for (const ei of opts.unreached(routed)) { busEnds.add(ei * 2); busEnds.add(ei * 2 + 1) }
    if (busEnds.size === before) break
    const plan2 = opts.plan(busEnds)
    // No side had two such ends to bus: the plan is the same, and so would its routing be.
    if (plan2.groups.every((x, i) => x === plan.groups[i])) break
    const again = opts.route(plan2)
    if (opts.cost(again) >= opts.cost(routed)) break
    plan = plan2; routed = again
  }
  return { plan, routed }
}

/** The offsets of a side's port lines from its middle: 0, ±8, ±16, ... while 3 px clear of the corners. */
export function portLines(half: number): number[] {
  const out = [0]
  for (let k = 1; k * PORT_LINE_STEP <= half - CORNER_MARGIN; k++) out.push(-k * PORT_LINE_STEP, k * PORT_LINE_STEP)
  return out.sort((a, b) => a - b)
}

/**
 * Offsets for a side's units, in order, on its `lines`: neighbours at least a line step plus their bands
 * apart, every band inside `room`, pinned units at their pins, each other unit as near its `want` as that
 * allows. Null when they cannot all fit: the one count capacity (step 3) and spacing (step 5) share.
 */
function pack(ext: readonly number[], lines: readonly number[], room: number, want: readonly number[], pins: ReadonlyArray<number | undefined>): number[] | null {
  const n = ext.length
  if (!n) return []
  const gap = (i: number) => PORT_LINE_STEP + ext[i - 1] + ext[i]
  const lo: number[] = new Array(n), hi: number[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const min = i === 0 ? -room + ext[0] : lo[i - 1] + gap(i)
    const l = lines.find(x => x >= min - EPS)
    if (l === undefined) return null
    const p = pins[i]
    if (p !== undefined) { if (p < l - EPS) return null; lo[i] = p } else lo[i] = l
    if (lo[i] + ext[i] > room + EPS) return null
  }
  for (let i = n - 1; i >= 0; i--) {
    const max = i === n - 1 ? room - ext[i] : hi[i + 1] - gap(i + 1)
    let h: number | undefined
    for (const x of lines) if (x <= max + EPS) h = x
    if (h === undefined) return null
    const p = pins[i]
    if (p !== undefined) { if (p > h + EPS) return null; hi[i] = p } else hi[i] = h
    if (hi[i] - ext[i] < -room - EPS || hi[i] < lo[i] - EPS) return null
  }
  const out: number[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const p = pins[i]
    if (p !== undefined) { out[i] = p; continue }
    const w = Math.min(hi[i], Math.max(lo[i], want[i]))
    let best = lo[i]
    for (const x of lines) if (x >= lo[i] - EPS && x <= hi[i] + EPS && Math.abs(x - w) < Math.abs(best - w) - EPS) best = x
    if (i > 0 && best < out[i - 1] + gap(i) - EPS) best = lines.find(x => x >= out[i - 1] + gap(i) - EPS)!
    out[i] = best
  }
  return out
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

  // Grid coordinates of row and column lines (and gaps between them), from the boxes: a uniform grid.
  const fit = (cell: ArrayLike<number>, at: (i: number) => number) => {
    let lo = -1, hi = -1
    for (let i = 0; i < n; i++) { if (lo < 0 || cell[i] < cell[lo]) lo = i; if (hi < 0 || cell[i] > cell[hi]) hi = i }
    const pitch = lo >= 0 && cell[hi] !== cell[lo] ? (at(hi) - at(lo)) / (cell[hi] - cell[lo]) : 1
    return (c: number) => (lo < 0 ? 0 : at(lo) + (c - cell[lo]) * pitch)
  }
  const rowY = fit(row, i => boxes[i].y), colX = fit(col, i => boxes[i].x)

  // ─── 1. shape and sides ─────────────────────────────────────────────────────
  const shape: Shape[] = edgeEnds.map(() => 'L')
  // An L both of whose shapes are clear of nodes: its L is chosen by crossings below.
  const either: boolean[] = edgeEnds.map(() => false)
  // A detour's gap: between rows (`row`, a row index + 0.5) or columns.
  const gapOf: Array<{ row: boolean; at: number } | undefined> = edgeEnds.map(() => undefined)
  const sides: Array<[PortSide, PortSide] | null> = edgeEnds.map((e, ei) => {
    if (!e) return null
    const [s, t] = e
    const dc = col[t] - col[s], dr = row[t] - row[s]
    if (dr === 0 && dc === 0) return null
    if (dr === 0) {
      if (between(byRow.get(row[s]), col[s], col[t])) { shape[ei] = 'U'; return [3, 3] }
      shape[ei] = 'straight'
      return [sideToward(dc, 0), sideToward(-dc, 0)]
    }
    if (dc === 0) {
      if (between(byCol.get(col[s]), row[s], row[t])) { shape[ei] = 'U'; return [0, 0] }
      shape[ei] = 'straight'
      return [sideToward(0, dr), sideToward(0, -dr)]
    }
    const l1 = !onRun(byCol.get(col[s]), row[s], row[t]) && !onRun(byRow.get(row[t]), col[t], col[s])
    const l2 = !onRun(byRow.get(row[s]), col[s], col[t]) && !onRun(byCol.get(col[t]), row[t], row[s])
    if (l1 && l2) either[ei] = true
    if (l1) return [sideToward(0, dr), sideToward(-dc, 0)]
    if (l2) return [sideToward(dc, 0), sideToward(0, -dr)]
    // Both Ls blocked: a detour, its gap chosen below.
    shape[ei] = 'Z'
    return [sideToward(0, dr), sideToward(0, -dr)]
  })
  // Detours: a U (same row or column, a node between) and an edge both of whose Ls a node stands on. It
  // runs out of its ends into one gap between rows (ends on the tops or bottoms) or between columns (ends
  // on the sides), along it, and in: through whichever gap, of those its legs reach without passing a node,
  // crosses the fewest legs already planned (Ls and straight edges first, then the detours, narrowest
  // first), each gap further out than the one beside its ends counting as one more crossing; then the gap
  // nearest the edge's own rows or columns; then the less crowded; then the first (top, left).
  {
    type Leg = { at: number; lo: number; hi: number }
    // vLegs run down a column (or a column gap) from row lo to hi; hLegs along a row (or a row gap).
    const vLegs: Leg[] = [], hLegs: Leg[] = []
    const rowRuns = new Map<number, Array<[number, number]>>(), colRuns = new Map<number, Array<[number, number]>>()
    const leg = (list: Leg[], at: number, a: number, b: number) => list.push({ at, lo: Math.min(a, b), hi: Math.max(a, b) })
    const run = (m: Map<number, Array<[number, number]>>, gap: number, a: number, b: number) => { (m.get(gap) ?? m.set(gap, []).get(gap)!).push([Math.min(a, b), Math.max(a, b)]) }
    const detours: number[] = []
    edgeEnds.forEach((e, ei) => {
      const sd = sides[ei]
      if (!e || !sd) return
      if (shape[ei] === 'U' || shape[ei] === 'Z') { detours.push(ei); return }
      if (either[ei]) return
      const [s, t] = e
      if (shape[ei] === 'straight') { if (col[s] === col[t]) leg(vLegs, col[s], row[s], row[t]); else leg(hLegs, row[s], col[s], col[t]); return }
      if (sd[0] === 1 || sd[0] === 3) { leg(vLegs, col[s], row[s], row[t]); leg(hLegs, row[t], col[s], col[t]) }
      else { leg(hLegs, row[s], col[s], col[t]); leg(vLegs, col[t], row[s], row[t]) }
    })
    let r0 = Infinity, r1 = -Infinity, c0 = Infinity, c1 = -Infinity
    for (let i = 0; i < n; i++) { r0 = Math.min(r0, row[i]); r1 = Math.max(r1, row[i]); c0 = Math.min(c0, col[i]); c1 = Math.max(c1, col[i]) }
    // No node strictly between lines a and b of one column's (row's) list.
    const clear = (list: number[] | undefined, a: number, b: number) => !list?.some(v => (v - a) * (v - b) < 0)
    const crossV = (at: number, lo: number, hi: number) => hLegs.filter(h => h.lo < at && at < h.hi && lo < h.at && h.at < hi).length
    const crossH = (at: number, lo: number, hi: number) => vLegs.filter(v => v.lo < at && at < v.hi && lo < v.at && v.at < hi).length
    const interleave = (runs: Array<[number, number]> | undefined, a: number, b: number) =>
      (runs ?? []).filter(([c, d]) => (a < c && c < b && b < d) || (c < a && a < d && d < b)).length
    const overlap = (runs: Array<[number, number]> | undefined, a: number, b: number) => (runs ?? []).filter(([c, d]) => c < b && a < d).length
    // A gap whose lanes are all taken along the span: the run would have to leave it, crossing on the way.
    const lanes = input.lanes ?? 4
    const full = (runs: Array<[number, number]> | undefined, a: number, b: number) => (overlap(runs, a, b) >= lanes ? lanes : 0)
    const extent = (ei: number) => { const [s, t] = edgeEnds[ei]!; return Math.abs(col[t] - col[s]) + Math.abs(row[t] - row[s]) }
    // An L that could go either way (Austin, 2026-12-14, amending rule B: "let the planner pick between an
    // edge's two Ls based on the number of crossings it makes"): the one whose legs cross fewer legs already
    // planned, rule B's (out by the top or bottom) on a tie. Narrowest first.
    const flexible = edgeEnds.map((_, ei) => ei).filter(ei => either[ei]).sort((a, b) => extent(a) - extent(b) || a - b)
    const est = new Map<number, [number, number]>()
    for (const ei of flexible) {
      const [s, t] = edgeEnds[ei]!
      const rlo = Math.min(row[s], row[t]), rhi = Math.max(row[s], row[t]), clo = Math.min(col[s], col[t]), chi = Math.max(col[s], col[t])
      // L1: down (up) the source's column, along the target's row; L2: along the source's row, down the target's column.
      const x1 = crossV(col[s], rlo, rhi) + crossH(row[t], clo, chi)
      const x2 = crossH(row[s], clo, chi) + crossV(col[t], rlo, rhi)
      const dc = col[t] - col[s], dr = row[t] - row[s]
      est.set(ei, [x1, x2])
      if (x2 < x1) {
        sides[ei] = [sideToward(dc, 0), sideToward(0, -dr)]
        leg(hLegs, row[s], col[s], col[t]); leg(vLegs, col[t], row[s], row[t])
      } else {
        leg(vLegs, col[s], row[s], row[t]); leg(hLegs, row[t], col[s], col[t])
      }
    }
    detours.sort((a, b) => extent(a) - extent(b) || a - b)
    const nV0 = vLegs.length, nH0 = hLegs.length
    for (const ei of detours) {
      const [s, t] = edgeEnds[ei]!
      type Cand = { key: number[]; apply: () => void }
      const cands: Cand[] = []
      if (col[s] !== col[t]) for (let k = r0 - 1; k <= r1; k++) {
        const g = k + 0.5
        if (!clear(byCol.get(col[s]), row[s], g) || !clear(byCol.get(col[t]), g, row[t])) continue
        const lo = Math.min(row[s], row[t]), hi = Math.max(row[s], row[t])
        const crossings = crossV(col[s], Math.min(row[s], g), Math.max(row[s], g)) + crossV(col[t], Math.min(row[t], g), Math.max(row[t], g)) + crossH(g, Math.min(col[s], col[t]), Math.max(col[s], col[t])) + interleave(rowRuns.get(g), Math.min(col[s], col[t]), Math.max(col[s], col[t])) + full(rowRuns.get(g), Math.min(col[s], col[t]), Math.max(col[s], col[t]))
        const out = g < lo ? lo - g : g > hi ? g - hi : 0
        cands.push({
          key: [crossings + Math.max(0, out - 0.5), out, overlap(rowRuns.get(g), Math.min(col[s], col[t]), Math.max(col[s], col[t])), 0, g],
          apply: () => {
            sides[ei] = [g > row[s] ? 1 : 3, g > row[t] ? 1 : 3]
            gapOf[ei] = { row: true, at: g }
            leg(vLegs, col[s], row[s], g); leg(vLegs, col[t], g, row[t]); leg(hLegs, g, col[s], col[t]); run(rowRuns, g, col[s], col[t])
          },
        })
      }
      if (row[s] !== row[t]) for (let k = c0 - 1; k <= c1; k++) {
        const h = k + 0.5
        if (!clear(byRow.get(row[s]), col[s], h) || !clear(byRow.get(row[t]), h, col[t])) continue
        const lo = Math.min(col[s], col[t]), hi = Math.max(col[s], col[t])
        const crossings = crossH(row[s], Math.min(col[s], h), Math.max(col[s], h)) + crossH(row[t], Math.min(col[t], h), Math.max(col[t], h)) + crossV(h, Math.min(row[s], row[t]), Math.max(row[s], row[t])) + interleave(colRuns.get(h), Math.min(row[s], row[t]), Math.max(row[s], row[t])) + full(colRuns.get(h), Math.min(row[s], row[t]), Math.max(row[s], row[t]))
        const out = h < lo ? lo - h : h > hi ? h - hi : 0
        cands.push({
          key: [crossings + Math.max(0, out - 0.5), out, overlap(colRuns.get(h), Math.min(row[s], row[t]), Math.max(row[s], row[t])), 1, h],
          apply: () => {
            sides[ei] = [h > col[s] ? 0 : 2, h > col[t] ? 0 : 2]
            gapOf[ei] = { row: false, at: h }
            leg(hLegs, row[s], col[s], h); leg(hLegs, row[t], h, col[t]); leg(vLegs, h, row[s], row[t]); run(colRuns, h, row[s], row[t])
          },
        })
      }
      if (!cands.length) continue
      cands.sort((a, b) => { for (let q = 0; q < a.key.length; q++) if (a.key[q] !== b.key[q]) return a.key[q] - b.key[q]; return 0 })
      cands[0].apply()
      const sd = sides[ei]!
      shape[ei] = sd[0] === sd[1] ? 'U' : 'Z'
    }
    // The detours' legs and runs in the gaps were not there when the Ls were chosen: an L that crosses fewer
    // of them the other way, all counted, takes the other L.
    const since = (list: Leg[], from: number) => list.slice(from)
    const crossOf = (vs: Leg[], hs: Leg[], vAt: number, vLo: number, vHi: number, hAt: number, hLo: number, hHi: number) =>
      hs.filter(h => h.lo < vAt && vAt < h.hi && vLo < h.at && h.at < vHi).length + vs.filter(v => v.lo < hAt && hAt < v.hi && hLo < v.at && v.at < hHi).length
    const dv = since(vLegs, nV0), dh = since(hLegs, nH0)
    for (const ei of flexible) {
      const [s, t] = edgeEnds[ei]!, [x1, x2] = est.get(ei)!
      const rlo = Math.min(row[s], row[t]), rhi = Math.max(row[s], row[t]), clo = Math.min(col[s], col[t]), chi = Math.max(col[s], col[t])
      const y1 = x1 + crossOf(dv, dh, col[s], rlo, rhi, row[t], clo, chi)
      const y2 = x2 + crossOf(dv, dh, col[t], rlo, rhi, row[s], clo, chi)
      const dc = col[t] - col[s], dr = row[t] - row[s]
      sides[ei] = y2 < y1 ? [sideToward(dc, 0), sideToward(0, -dr)] : [sideToward(0, dr), sideToward(-dc, 0)]
    }
  }

  // A given group's members share their hub's side: the first member's.
  const groupSide = new Map<number, PortSide>()
  edgeEnds.forEach((e, ei) => {
    const g = groups[ei], sd = sides[ei]
    if (!e || g === undefined || !sd) return
    const at = hubEnd(ei) === e[0] ? 0 : 1
    const known = groupSide.get(g)
    if (known === undefined) groupSide.set(g, sd[at]); else sd[at] = known
  })

  // Ends per node side, keyed node * 4 + side.
  const key = (node: number, side: number) => node * 4 + side
  const sideEnds = new Map<number, End[]>()
  const addEnd = (k: number, end: End) => { (sideEnds.get(k) ?? sideEnds.set(k, []).get(k)!).push(end) }
  const moveEnd = (end: End, side: PortSide) => {
    const sd = sides[end.edge]!, at = end.role === 1 ? 0 : 1
    const from = sideEnds.get(key(end.node, sd[at]))!
    from.splice(from.indexOf(end), 1)
    sd[at] = side
    addEnd(key(end.node, side), end)
  }
  edgeEnds.forEach((e, ei) => {
    const sd = sides[ei]
    if (!e || !sd) return
    addEnd(key(e[0], sd[0]), { edge: ei, role: 1, node: e[0], other: e[1] })
    addEnd(key(e[1], sd[1]), { edge: ei, role: 0, node: e[1], other: e[0] })
  })
  // An end shares its group's port when it is its group's hub end.
  const isShared = (end: End) => groups[end.edge] !== undefined && hubEnd(end.edge) === end.node && (end.role === 1) === (edgeEnds[end.edge]![0] === end.node)

  // ─── 2. buses ───────────────────────────────────────────────────────────────
  // Declared only by capacity (step 3), when a side cannot hold its ends (Austin, 2026-12-14: #443's trigger
  // of more than 4 ends goes), or cannot be reached on its own ports (`busEnds`, after step 3). A bus's members keep their own sides at their other ends (their Ls): a bus
  // only shares the hub's port.
  const declare = (members: number[], hub: number) => {
    const g = nextGroup++
    for (const ei of members) groups[ei] = g
    hubOf.set(g, hub)
  }
  // One side's buses: its 2 or more lone ends (not yet in a bus) of one direction and class become one bus,
  // one per direction and class (step 3). An edge belongs to one bus: the first of its two sides bused.
  const busSides = (k: number): boolean => {
    const list = sideEnds.get(k)
    if (!list) return false
    const by = new Map<number, number[]>()
    for (const end of list) {
      if (groups[end.edge] !== undefined) continue
      const c = end.role * 4 + slotClass[end.edge]
      ;(by.get(c) ?? by.set(c, []).get(c)!).push(end.edge)
    }
    let any = false
    // Largest first (then by direction and class), so group numbers follow the same order as before.
    const sets = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, m]) => m).sort((a, b) => b.length - a.length)
    for (const members of sets) if (members.length >= 2) { declare(members, Math.floor(k / 4)); any = true }
    return any
  }

  // ─── 3. capacity, 4. order ──────────────────────────────────────────────────
  const turnedEnds = new Map<number, PortSide>() // edge * 2 + role -> the side the end turned from
  const offsetOf = new Map<number, number>() // edge * 2 + role -> offset, as step 5 places them
  // Where an end's partner meets its node: its port once placed, else its node's middle.
  const partnerAt = (end: End): { x: number; y: number } => {
    const b = boxes[end.other]
    const off = offsetOf.get(end.edge * 2 + (1 - end.role))
    if (off === undefined) return { x: b.x, y: b.y }
    const ps = sides[end.edge]![end.role === 1 ? 1 : 0]
    return ps === 1 || ps === 3 ? { x: b.x + off, y: b.y + (ps === 1 ? b.hh : -b.hh) } : { x: b.x + (ps === 0 ? b.hw : -b.hw), y: b.y + off }
  }
  const along = (side: number, node: number) => (side === 1 || side === 3 ? boxes[node].x : boxes[node].y)
  const across = (side: number, node: number) => (side === 1 || side === 3 ? boxes[node].y : boxes[node].x)
  // Which way along `side`'s axis an end that turned from `from` heads: toward the side it left.
  const turnSign = (from: PortSide) => (from === 0 || from === 1 ? 1 : -1)
  const unitsOf = (k: number): Unit[] => {
    const list = sideEnds.get(k) ?? []
    const side = k % 4, node = Math.floor(k / 4)
    const mid = along(side, node)
    const byGroup = new Map<number, End[]>()
    const units: Unit[] = []
    for (const end of list) {
      if (isShared(end)) { const g = groups[end.edge]!; (byGroup.get(g) ?? byGroup.set(g, []).get(g)!).push(end) }
      else units.push(mkUnit([end]))
    }
    for (const ends of byGroup.values()) units.push(mkUnit(ends))
    function lead(end: End): { a: number; sign: number; dist: number; turned: boolean } {
      const p = partnerAt(end)
      const a = (side === 1 || side === 3 ? p.x : p.y) - mid
      const from = turnedEnds.get(end.edge * 2 + end.role)
      if (from !== undefined) return { a, sign: turnSign(from), dist: 0, turned: true }
      const sign = Math.abs(a) < 0.5 ? 0 : Math.sign(a)
      switch (shape[end.edge]) {
        case 'straight': return { a, sign: 0, dist: 0, turned: false }
        case 'U':
        case 'Z': {
          // It turns in its gap (along it: the side's axis), the gap's distance out.
          const gp = gapOf[end.edge]
          if (!gp) return { a, sign, dist: 0, turned: false }
          return { a, sign, dist: Math.abs((gp.row ? rowY(gp.at) : colX(gp.at)) - across(side, node)), turned: false }
        }
        default: return { a, sign, dist: Math.abs((side === 1 || side === 3 ? p.y : p.x) - across(side, node)), turned: false }
      }
    }
    function mkUnit(ends: End[]): Unit {
      const leads = ends.map(lead)
      const at = leads.reduce((sum, l) => sum + l.a, 0) / leads.length
      const sign = leads.every(l => l.sign > 0) ? 1 : leads.every(l => l.sign < 0) ? -1 : 0
      const dist = Math.min(...leads.map(l => l.dist))
      const edge = Math.min(...ends.map(e => e.edge))
      const ext = ends.length > 1 ? ((ends.length - 1) * BAND_GAP) / 2 : 0
      return { ends, at, sign, dist, edge, turned: leads.some(l => l.turned), ext }
    }
    // Two U leads to one node in one gap tie on sign and dist. Ordered by `at` both ways (#641: test-page's
    // Dashboard and Settings, joined both ways over Help & Support), their spans interleave and must cross;
    // the one whose port at the other node is farther along goes outside at both ends, so the Us nest.
    // The plan's tie-break only: the channel router's re-deal sorts by `comparePortLeads` alone, reading each
    // turn from the drawn paths, where nested Us no longer tie.
    // Done after the sort, each such group dealt farthest first into the slots it already holds: an override
    // inside the comparator would not be transitive with a third lead tied between them.
    const uTo = (u: Unit) => (u.ends.every(e => shape[e.edge] === 'U' && e.other === u.ends[0].other) ? u.ends[0].other : -1)
    units.sort(comparePortLeads)
    const tied = new Map<string, number[]>()
    units.forEach((u, i) => {
      const to = uTo(u)
      if (u.sign === 0 || to < 0) return
      const key = `${u.sign}|${u.dist}|${to}`
      tied.set(key, [...(tied.get(key) ?? []), i])
    })
    for (const slots of tied.values()) {
      if (slots.length < 2) continue
      const dealt = slots.map(i => units[i]).sort((a, b) => b.at - a.at)
      slots.forEach((i, k) => { units[i] = dealt[k] })
    }
    return units
  }
  const halfOf = (k: number) => (k % 4 === 1 || k % 4 === 3 ? boxes[Math.floor(k / 4)].hw : boxes[Math.floor(k / 4)].hh)
  const fits = (k: number) => {
    const units = unitsOf(k)
    return pack(units.map(u => u.ext), portLines(halfOf(k)), halfOf(k) - CORNER_MARGIN, units.map(() => 0), units.map(() => undefined)) !== null
  }
  let turned = 0
  // Send the units at the ends of a side's order round the corner while the side cannot hold them and the
  // neighbouring side can take them. The neighbours: before the first unit and after the last (top and
  // bottom run left to right, left and right top to bottom).
  // The plan's movable state, so a turn that does not help can be taken back whole.
  const save = () => ({ sides: sides.map(sd => (sd ? ([...sd] as [PortSide, PortSide]) : null)), ends: new Map([...sideEnds].map(([k, v]) => [k, [...v]])), turned: new Map(turnedEnds) })
  const restore = (st: ReturnType<typeof save>) => {
    st.sides.forEach((sd, i) => { sides[i] = sd })
    sideEnds.clear(); for (const [k, v] of st.ends) sideEnds.set(k, v)
    turnedEnds.clear(); for (const [k, v] of st.turned) turnedEnds.set(k, v)
  }
  // `depth` 1: the neighbour a unit turned onto passes its own far unit on round its other corner.
  const turnOut = (k: number, depth = 0): boolean => {
    const side = k % 4, node = Math.floor(k / 4)
    const [before, after] = (side === 1 || side === 3 ? [2, 0] : [3, 1]) as [PortSide, PortSide]
    let any = false
    while (!fits(k)) {
      const units = unitsOf(k)
      const first = units[0], last = units[units.length - 1]
      const tries: Array<[Unit, PortSide]> = []
      const firstOut = -first.at, lastOut = last.at
      if (lastOut >= firstOut) { if (!last.turned) tries.push([last, after]); if (!first.turned && first !== last) tries.push([first, before]) }
      else { if (!first.turned) tries.push([first, before]); if (!last.turned && first !== last) tries.push([last, after]) }
      let done = false
      for (const [u, to] of tries) {
        const st = save()
        for (const end of u.ends) { turnedEnds.set(end.edge * 2 + end.role, side as PortSide); moveEnd(end, to) }
        if (fits(key(node, to)) || (depth === 0 && turnOut(key(node, to), 1) && fits(key(node, to)) && unitsOf(k).length < units.length)) { done = true; break }
        restore(st)
      }
      if (!done) break
      turned++
      any = true
    }
    return any
  }
  for (let pass = 0; pass < 6; pass++) {
    let moved = false
    for (const k of [...sideEnds.keys()].sort((a, b) => a - b)) {
      if (fits(k)) continue
      if (turnOut(k)) moved = true
      if (fits(k) || !buses) continue
      if (busSides(k)) moved = true
      if (turnOut(k)) moved = true
      // Still full: its neighbouring sides bus their own ends to make room, and it turns round onto them.
      const node = Math.floor(k / 4), side = k % 4
      for (const nb of (side === 1 || side === 3 ? [2, 0] : [3, 1])) {
        if (fits(k)) break
        if (busSides(node * 4 + nb)) { moved = true; if (turnOut(k)) moved = true }
      }
    }
    if (!moved) break
  }
  if (buses && input.busEnds) {
    const unreached = input.busEnds
    // Sides in key order (node, then side): an edge flagged at both ends joins the bus of the first side
    // that has 2 or more such lone ends; a lone end at a leaf side declares nothing, so it buses at the hub.
    for (const [k, list] of [...sideEnds].sort((a, b) => a[0] - b[0])) if (list.some(e => unreached.has(e.edge * 2 + e.role))) busSides(k)
  }

  // ─── 5. spacing ─────────────────────────────────────────────────────────────
  // Sides busiest first. A straight edge's end takes the offset its other end got, when its other end is a
  // lone end on the facing side and the offset is free here, so the edge stays one straight segment.
  let stacked = 0
  const facing = (ei: number) => {
    const e = edgeEnds[ei]!, sd = sides[ei]!
    const dc = col[e[1]] - col[e[0]], dr = row[e[1]] - row[e[0]]
    return sd[0] === sideToward(dc, dr === 0 ? 0 : dc === 0 ? dr : 0) && sd[1] === sideToward(-dc, dr === 0 ? 0 : dc === 0 ? -dr : 0)
  }
  // Facing sides (#587 review 2): the bottom of a node and the top of the node right below it (the right and
  // left of row neighbours) send their leads into one gap, on its lines. A side keeps off the lines its
  // facing side already took, but for a straight edge between the two, while it can.
  const cellNode = new Map<string, number>()
  for (let i = 0; i < n; i++) cellNode.set(`${col[i]},${row[i]}`, i)
  const facingKey = (k: number): number | undefined => {
    const node = Math.floor(k / 4), side = k % 4
    const [dc, dr] = side === 0 ? [1, 0] : side === 1 ? [0, 1] : side === 2 ? [-1, 0] : [0, -1]
    const m = cellNode.get(`${col[node] + dc},${row[node] + dr}`)
    return m === undefined ? undefined : key(m, (side + 2) % 4)
  }
  const placedAt = new Map<number, number[]>() // side key -> its ports along the side's axis, absolute
  const sideOrder = [...sideEnds.keys()].map(k => ({ k, u: unitsOf(k).length })).sort((a, b) => b.u - a.u || a.k - b.k)
  for (const { k } of sideOrder) {
    const units = unitsOf(k)
    if (!units.length) continue
    const half = halfOf(k), room = half - CORNER_MARGIN
    const mid = along(k % 4, Math.floor(k / 4))
    const allLines = portLines(half)
    const fk = facingKey(k)
    const taken = fk === undefined ? [] : (placedAt.get(fk) ?? [])
    const ext = units.map(u => u.ext)
    const pins = units.map(u => {
      const end = u.ends[0]
      if (u.ends.length !== 1 || u.turned || shape[end.edge] !== 'straight' || groups[end.edge] !== undefined || !facing(end.edge)) return undefined
      const p = offsetOf.get(end.edge * 2 + (1 - end.role))
      return p !== undefined && allLines.includes(p) ? p : undefined
    })
    const free = allLines.filter(l => pins.includes(l) || !taken.some(t => Math.abs(mid + l - t) < EPS))
    // Where each unit would like to be: centred 16 px apart (8 when 16 does not fit), or spaced out from the pins.
    const gap = (i: number, pitch: number) => pitch + ext[i - 1] + ext[i]
    const want = (pitch: number, pinned: ReadonlyArray<number | undefined>): number[] => {
      const pos: number[] = new Array(units.length)
      const at = pinned.map((p, i) => (p === undefined ? -1 : i)).filter(i => i >= 0)
      if (!at.length) {
        pos[0] = 0
        for (let i = 1; i < units.length; i++) pos[i] = pos[i - 1] + gap(i, pitch)
        const shift = (pos[0] - ext[0] + pos[pos.length - 1] + ext[ext.length - 1]) / 2
        return pos.map(p => p - shift)
      }
      for (const i of at) pos[i] = pinned[i]!
      for (let i = at[0] - 1; i >= 0; i--) pos[i] = pos[i + 1] - gap(i + 1, pitch)
      for (let i = at[at.length - 1] + 1; i < units.length; i++) pos[i] = pos[i - 1] + gap(i, pitch)
      for (let q = 0; q + 1 < at.length; q++) {
        const a = at[q], b = at[q + 1]
        for (let i = a + 1; i < b; i++) pos[i] = pos[a] + ((pos[b] - pos[a]) * (i - a)) / (b - a)
      }
      return pos
    }
    const inside = (pos: number[]) => pos[0] - ext[0] >= -room - EPS && pos[pos.length - 1] + ext[ext.length - 1] <= room + EPS
    const place = (pinned: ReadonlyArray<number | undefined>) => {
      let w = want(SIDE_PORT_PITCH, pinned)
      if (!inside(w)) w = want(SIDE_PORT_MIN_PITCH, pinned)
      return (free.length < allLines.length ? pack(ext, free, room, w, pinned) : null) ?? pack(ext, allLines, room, w, pinned)
    }
    // Pins that cannot all hold: keep them one at a time, in order, while they still fit.
    let out = place(pins)
    if (!out && pins.some(p => p !== undefined)) {
      const kept: Array<number | undefined> = units.map(() => undefined)
      for (let i = 0; i < pins.length; i++) {
        if (pins[i] === undefined) continue
        kept[i] = pins[i]
        if (!place(kept)) kept[i] = undefined
      }
      out = place(kept)
    }
    if (!out) {
      // A node too full for its ends (step 3 found no room): each unit on the nearest line to its place at
      // the least pitch, sharing a line when it must. Counted, never dropped.
      const w = want(SIDE_PORT_MIN_PITCH, units.map(() => undefined))
      out = w.map(p => allLines.reduce((b, l) => (Math.abs(l - p) < Math.abs(b - p) - EPS ? l : b), allLines[0]))
      for (let i = 1; i < out.length; i++) if (out[i] < out[i - 1] + PORT_LINE_STEP - EPS) stacked++
    }
    units.forEach((u, i) => { for (const end of u.ends) offsetOf.set(end.edge * 2 + end.role, out![i]) })
    placedAt.set(k, out.map(o => mid + o))
  }

  const ports: Array<[PlannedPort, PlannedPort] | null> = edgeEnds.map((e, ei) => {
    const sd = sides[ei]
    if (!e || !sd) return null
    return [{ side: sd[0], offset: offsetOf.get(ei * 2 + 1) ?? 0 }, { side: sd[1], offset: offsetOf.get(ei * 2) ?? 0 }]
  })
  return { ports, groups, hubOf, turned, stacked, gaps: gapOf }
}
